import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { AppConfig } from './config/AppConfig';
import { ErrorHandlerMiddleware } from './middlewares/ErrorHandlerMiddleware';

/**
 * Classe principal do servidor: cria a aplicação NestJS (Express por baixo), configura CORS para o
 * Angular (porta 4200), prefixo /api, validação dos DTOs, filtro global de erros e sobe na porta 3000.
 */
export class AppServer {
  private readonly logger = new Logger('AppServer');
  private app: NestExpressApplication | null = null;

  async start(): Promise<void> {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['log', 'warn', 'error'] });
    this.app = app;

    app.setGlobalPrefix('api');
    app.enableCors({
      origin: AppConfig.corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Accept'],
    });
    app.useBodyParser('json', { limit: '5mb' });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidUnknownValues: false,
        stopAtFirstError: true,
        validationError: { target: false, value: false },
      }),
    );
    app.useGlobalFilters(new ErrorHandlerMiddleware());
    app.disable('x-powered-by');
    app.enableShutdownHooks();

    await app.listen(AppConfig.port);
    this.logger.log(`API REST (NestJS) disponível em http://localhost:${AppConfig.port}/api`);
  }

  async stop(): Promise<void> {
    await this.app?.close();
  }
}
