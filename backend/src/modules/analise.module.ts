import { Module } from '@nestjs/common';
import { AnaliseEcologicaController } from '../controllers/AnaliseEcologicaController';
import { CenarioModule } from './cenario.module';
import { MathModule } from './math.module';

/** Cálculo ecológico sob demanda (/api/analise/calcular). */
@Module({
  imports: [MathModule, CenarioModule],
  controllers: [AnaliseEcologicaController],
})
export class AnaliseModule {}
