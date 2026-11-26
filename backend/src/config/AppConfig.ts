import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

export interface DatabaseSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  maintenanceDatabase: string;
}

/**
 * Centraliza a leitura das variáveis de ambiente (.env) com valores padrão
 * para execução local (backend na porta 3000 e frontend Angular na 4200).
 */
export class AppConfig {
  static get port(): number {
    return AppConfig.toInt(process.env.PORT, 3000);
  }

  static get corsOrigins(): string[] {
    const raw = process.env.CORS_ORIGIN ?? 'http://localhost:4200,http://127.0.0.1:4200';
    return raw
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  }

  static get database(): DatabaseSettings {
    return {
      host: process.env.PGHOST ?? 'localhost',
      port: AppConfig.toInt(process.env.PGPORT, 5432),
      user: process.env.PGUSER ?? 'postgres',
      password: process.env.PGPASSWORD ?? 'postgres',
      database: process.env.PGDATABASE ?? 'tabela_vida',
      maintenanceDatabase: process.env.PGMAINTENANCE_DB ?? 'postgres',
    };
  }

  /**
   * Caminho do script.sql. Ordem de busca: SQL_SCRIPT_PATH, backend/database/script.sql
   * e, por último, o script.sql da raiz /sistema.
   */
  static get sqlScriptPath(): string {
    const backendRoot = path.resolve(__dirname, '..', '..');
    const candidates = [
      process.env.SQL_SCRIPT_PATH ? path.resolve(backendRoot, process.env.SQL_SCRIPT_PATH) : '',
      path.join(backendRoot, 'database', 'script.sql'),
      path.join(backendRoot, '..', 'script.sql'),
    ].filter((candidate) => candidate.length > 0);

    const found = candidates.find((candidate) => fs.existsSync(candidate));
    return found ?? candidates[0];
  }

  private static toInt(value: string | undefined, fallback: number): number {
    const parsed = Number.parseInt(value ?? '', 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
}
