import { Global, Module } from '@nestjs/common';
import { DatabaseConnection } from './DatabaseConnection';

/** Disponibiliza o singleton DatabaseConnection (pool pg) para todos os módulos. */
@Global()
@Module({
  providers: [{ provide: DatabaseConnection, useFactory: () => DatabaseConnection.getInstance() }],
  exports: [DatabaseConnection],
})
export class DatabaseModule {}
