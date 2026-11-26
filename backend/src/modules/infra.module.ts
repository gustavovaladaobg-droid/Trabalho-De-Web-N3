import { Module } from '@nestjs/common';
import { InfraController } from '../controllers/InfraController';

/** Saúde da API e restauração da carga do script.sql (/api/health, /api/database/seed). */
@Module({
  controllers: [InfraController],
})
export class InfraModule {}
