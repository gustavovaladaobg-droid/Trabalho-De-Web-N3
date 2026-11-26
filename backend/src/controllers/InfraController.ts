import { Controller, Get, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AppConfig } from '../config/AppConfig';
import { DatabaseConnection } from '../config/DatabaseConnection';

/** Infraestrutura: saúde da API/PostgreSQL e restauração da carga inicial do script.sql. */
@Controller()
export class InfraController {
  private readonly iniciadoEm = new Date();

  constructor(private readonly db: DatabaseConnection) {}

  @Get('health')
  async health(@Res({ passthrough: true }) res: Response) {
    try {
      const banco = await this.db.ping();
      return {
        status: 'ok',
        servico: 'tabela-de-vida-backend (NestJS)',
        banco: { ...banco, nome: this.db.databaseName },
        uptimeSegundos: Math.round(process.uptime()),
        iniciadoEm: this.iniciadoEm.toISOString(),
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return {
        status: 'degradado',
        servico: 'tabela-de-vida-backend (NestJS)',
        banco: { conectado: false, erro: (error as Error).message },
        timestamp: new Date().toISOString(),
      };
    }
  }

  /** POST /api/database/seed: reaplica o script.sql (DDL + DML) no PostgreSQL. */
  @Post('database/seed')
  @HttpCode(HttpStatus.OK)
  async seed() {
    await this.db.executeSqlScript(AppConfig.sqlScriptPath);
    const totais = await this.db.query<Record<string, number>>(
      `SELECT (SELECT COUNT(*) FROM culturas)::int AS culturas,
              (SELECT COUNT(*) FROM pragas)::int AS pragas,
              (SELECT COUNT(*) FROM areas_experimentais)::int AS areas,
              (SELECT COUNT(*) FROM cenarios_analiticos)::int AS cenarios,
              (SELECT COUNT(*) FROM talhoes)::int AS talhoes,
              (SELECT COUNT(*) FROM amostras_coleta)::int AS amostras,
              (SELECT COUNT(*) FROM contagens_fase)::int AS contagens`,
    );
    return { mensagem: 'Carga inicial do script.sql restaurada.', totais: totais.rows[0], timestamp: new Date().toISOString() };
  }
}
