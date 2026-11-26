import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { DatabaseModule } from './config/database.module';
import { RequestLoggerMiddleware } from './middlewares/RequestLoggerMiddleware';
import { ApiRouterModule } from './routes/ApiRouter';

@Module({
  imports: [DatabaseModule, ApiRouterModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggerMiddleware).forRoutes('{*caminho}');
  }
}
