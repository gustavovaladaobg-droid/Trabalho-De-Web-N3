import fs from 'fs/promises';
import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Client, Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';
import { AppConfig, DatabaseSettings } from './AppConfig';

// NUMERIC (OID 1700) e BIGINT/COUNT (OID 20) chegam como string no driver pg.
// Convertidos para number para manter precisão IEEE 754 de 64 bits (RNF006).
types.setTypeParser(1700, (value: string) => Number.parseFloat(value));
types.setTypeParser(20, (value: string) => Number.parseInt(value, 10));

/** Cliente transacional entregue ao callback de withTransaction(). */
export interface TransactionClient {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

/** Executor comum: o próprio DatabaseConnection (pool) ou um cliente de transação. */
export type SqlExecutor = TransactionClient;

/**
 * Singleton responsável pelo pool de conexões PostgreSQL, transações ACID
 * (BEGIN / COMMIT / ROLLBACK) e aplicação automática do script.sql.
 * No NestJS é registrado como provider global (DatabaseModule) via getInstance().
 */
@Injectable()
export class DatabaseConnection implements SqlExecutor, OnModuleInit, OnApplicationShutdown {
  private static instance: DatabaseConnection | null = null;
  private readonly logger = new Logger('DatabaseConnection');

  private readonly pool: Pool;
  private readonly settings: DatabaseSettings;

  private constructor(settings: DatabaseSettings) {
    this.settings = settings;
    this.pool = new Pool({
      host: settings.host,
      port: settings.port,
      user: settings.user,
      password: settings.password,
      database: settings.database,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    this.pool.on('error', (error) => {
      this.logger.error(`Erro inesperado em conexão ociosa do pool: ${error.message}`);
    });
  }

  static getInstance(): DatabaseConnection {
    if (!DatabaseConnection.instance) {
      DatabaseConnection.instance = new DatabaseConnection(AppConfig.database);
    }
    return DatabaseConnection.instance;
  }

  get databaseName(): string {
    return this.settings.database;
  }

  /** Consulta parametrizada ($1, $2, ...) tipada (RNF014). */
  async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    return this.pool.query<T>(sql, params);
  }

  /** Executa o callback dentro de uma transação. Qualquer erro aciona ROLLBACK. */
  async withTransaction<T>(callback: (client: TransactionClient) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback({
        query: <R extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []) =>
          client.query<R>(sql, params),
      });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        this.logger.error(`Falha no ROLLBACK: ${(rollbackError as Error).message}`);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  /** Aplica um arquivo .sql completo (DDL + DML) em uma única conexão. */
  async executeSqlScript(filePath: string = AppConfig.sqlScriptPath): Promise<void> {
    const sql = await fs.readFile(filePath, 'utf-8');
    const client = await this.pool.connect();
    try {
      await client.query(sql);
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* o script já pode ter encerrado a transação */
      }
      throw error;
    } finally {
      client.release();
    }
  }

  /** Verifica se as 9 tabelas do esquema já existem no banco. */
  async isSchemaInitialized(): Promise<boolean> {
    const tables = [
      'usuarios',
      'areas_experimentais',
      'culturas',
      'pragas',
      'cenarios_analiticos',
      'cenario_fases',
      'talhoes',
      'amostras_coleta',
      'contagens_fase',
    ];
    const result = await this.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
         FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [tables],
    );
    return (result.rows[0]?.total ?? 0) === tables.length;
  }

  /** Cria o banco PGDATABASE (conectando no banco de manutenção) caso ele ainda não exista. */
  async ensureDatabaseExists(): Promise<boolean> {
    const admin = new Client({
      host: this.settings.host,
      port: this.settings.port,
      user: this.settings.user,
      password: this.settings.password,
      database: this.settings.maintenanceDatabase,
      connectionTimeoutMillis: 5_000,
    });
    await admin.connect();
    try {
      const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [this.settings.database]);
      if (exists.rowCount && exists.rowCount > 0) {
        return false;
      }
      const safeName = this.settings.database.replace(/"/g, '""');
      await admin.query(`CREATE DATABASE "${safeName}" ENCODING 'UTF8'`);
      return true;
    } finally {
      await admin.end();
    }
  }

  /**
   * Inicialização usada pelo AppServer: garante o banco e aplica o script.sql
   * somente quando o esquema ainda não foi criado.
   */
  async initialize(): Promise<{ bancoCriado: boolean; scriptAplicado: boolean }> {
    const bancoCriado = await this.ensureDatabaseExists();
    const schemaPronto = await this.isSchemaInitialized();
    if (!schemaPronto) {
      await this.executeSqlScript();
    }
    return { bancoCriado, scriptAplicado: !schemaPronto };
  }

  /** Hook do NestJS: cria o banco e aplica o script.sql antes de aceitar requisições. */
  async onModuleInit(): Promise<void> {
    const { bancoCriado, scriptAplicado } = await this.initialize();
    if (bancoCriado) this.logger.log(`Banco "${this.databaseName}" criado.`);
    if (scriptAplicado) this.logger.log('Esquema inexistente: script.sql aplicado com a carga inicial.');
    this.logger.log(`Conectado ao PostgreSQL ${this.settings.host}:${this.settings.port}/${this.databaseName}`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }

  async ping(): Promise<{ conectado: boolean; latenciaMs: number; versao: string }> {
    const inicio = process.hrtime.bigint();
    const result = await this.query<{ versao: string }>('SELECT version() AS versao');
    const latenciaMs = Number(process.hrtime.bigint() - inicio) / 1e6;
    return { conectado: true, latenciaMs: Math.round(latenciaMs * 100) / 100, versao: result.rows[0]?.versao ?? '' };
  }

  async close(): Promise<void> {
    if (DatabaseConnection.instance === this) {
      DatabaseConnection.instance = null;
      await this.pool.end();
    }
  }
}
