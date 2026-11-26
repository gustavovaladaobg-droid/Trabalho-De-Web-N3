import { Module } from '@nestjs/common';
import { LifeTableMathEngine } from '../services/LifeTableMathEngine';

/** Motor matemático e estatístico da Tabela de Vida (sem dependência de banco). */
@Module({
  providers: [LifeTableMathEngine],
  exports: [LifeTableMathEngine],
})
export class MathModule {}
