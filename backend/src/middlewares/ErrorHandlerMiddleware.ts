import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger, NotFoundException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiException } from '../models/DomainModels';

interface ErroPostgres {
  code?: string;
  detail?: string;
  constraint?: string;
  message?: string;
}

/**
 * Filtro global de exceções (no NestJS, o tratamento centralizado de erros é um ExceptionFilter).
 * Intercepta ApiException, erros de validação dos DTOs, rotas inexistentes, erros do PostgreSQL
 * e falhas inesperadas, respondendo sempre { status, erro, detalhes?, caminho, metodo, timestamp }.
 */
@Catch()
export class ErrorHandlerMiddleware implements ExceptionFilter {
  private readonly logger = new Logger('ErrorHandler');

  catch(exception: unknown, host: ArgumentsHost): void {
    const contexto = host.switchToHttp();
    const req = contexto.getRequest<Request>();
    const res = contexto.getResponse<Response>();
    const { status, mensagem, detalhes } = this.traduzir(exception, req);

    if (status >= 500) {
      this.logger.error(`${req.method} ${req.originalUrl}: ${(exception as Error)?.stack ?? String(exception)}`);
    }
    if (res.headersSent) {
      return;
    }
    res.status(status).json({
      status,
      erro: mensagem,
      ...(detalhes !== undefined ? { detalhes } : {}),
      caminho: req.originalUrl,
      metodo: req.method,
      timestamp: new Date().toISOString(),
    });
  }

  private traduzir(exception: unknown, req: Request): { status: number; mensagem: string; detalhes?: unknown } {
    if (exception instanceof ApiException) {
      return { status: exception.statusCode, mensagem: exception.message, detalhes: exception.details };
    }

    if (exception instanceof NotFoundException && /^Cannot (GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)/.test(exception.message)) {
      return { status: HttpStatus.NOT_FOUND, mensagem: `Rota ${req.method} ${req.originalUrl} não encontrada.` };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const corpo = exception.getResponse() as { message?: string | string[]; erro?: string } | string;
      if (typeof corpo === 'object' && Array.isArray(corpo.message)) {
        // "talhoes.0.amostras.3.latitude ..." -> "talhoes[0].amostras[3]: latitude ..."
        const mensagens = [
          ...new Set(
            corpo.message.map((m) =>
              m.replace(/^((?:[A-Za-z]+\.\d+\.)+)/, (prefixo) => `${prefixo.slice(0, -1).replace(/\.(\d+)/g, '[$1]')}: `),
            ),
          ),
        ];
        return { status, mensagem: `Dados inválidos: ${mensagens.join(' ')}`, detalhes: mensagens };
      }
      if (status === HttpStatus.BAD_REQUEST && /JSON/i.test(exception.message)) {
        return { status, mensagem: 'JSON malformado no corpo da requisição.' };
      }
      if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
        return { status, mensagem: 'Corpo da requisição excede o limite permitido.' };
      }
      const mensagem = typeof corpo === 'string' ? corpo : corpo.erro ?? (Array.isArray(corpo.message) ? corpo.message.join('; ') : corpo.message) ?? exception.message;
      return { status, mensagem: String(mensagem) };
    }

    const pg = exception as ErroPostgres;
    switch (pg?.code) {
      case '23505':
        return { status: 409, mensagem: 'Registro duplicado.', detalhes: pg.detail };
      case '23503':
        return { status: 409, mensagem: 'Violação de integridade referencial.', detalhes: pg.detail };
      case '23514':
        return { status: 400, mensagem: 'Valor fora das restrições do banco de dados.', detalhes: pg.constraint };
      case '22P02':
      case '22003':
      case '22007':
      case '22008':
        return { status: 400, mensagem: 'Valor com formato inválido para o banco de dados.', detalhes: pg.message };
      case 'ECONNREFUSED':
      case '57P01':
      case '3D000':
      case '28P01':
        return { status: 503, mensagem: 'Banco de dados PostgreSQL indisponível.', detalhes: pg.message };
      case '42P01':
        return { status: 503, mensagem: 'Esquema do banco não inicializado. Execute o script.sql.', detalhes: pg.message };
      default:
        return { status: 500, mensagem: 'Erro interno do servidor.' };
    }
  }
}
