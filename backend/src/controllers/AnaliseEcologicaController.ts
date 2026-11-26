import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CenarioService } from '../services/CenarioService';
import { LifeTableMathEngine, PlotInput, StageInput } from '../services/LifeTableMathEngine';
import { ApiException } from '../models/DomainModels';
import { CalcularAnaliseDto } from '../dto/CalcularAnaliseDto';

/**
 * POST /api/analise/calcular: executa o LifeTableMathEngine sobre um payload de fases e talhões
 * (ou sobre um cenário persistido, informando cenarioId).
 */
@Controller('analise')
export class AnaliseEcologicaController {
  constructor(
    private readonly mathEngine: LifeTableMathEngine,
    private readonly cenarioService: CenarioService,
  ) {}

  @Post('calcular')
  @HttpCode(HttpStatus.OK)
  async calcularTabelaDeVida(@Body() dto: CalcularAnaliseDto) {
    const inicio = process.hrtime.bigint();
    const usarPlanilha100rx = dto.usarPlanilha100rx ?? false;

    let stages: StageInput[];
    let plots: PlotInput[];
    let origem: 'banco' | 'payload';

    if (dto.cenarioId) {
      const cenario = await this.cenarioService.buscarCenario(dto.cenarioId);
      stages = this.cenarioService.paraStages(cenario);
      plots = this.cenarioService.paraPlots(cenario);
      origem = 'banco';
    } else {
      stages = (dto.fases ?? []).map((f) => ({ codigo: f.codigo, label: f.label?.trim() || f.codigo }));
      plots = (dto.talhoes ?? []).map((talhao, i) => {
        const contagens: Record<string, number[]> = {};
        for (const stage of stages) {
          const valores = talhao.contagens[stage.codigo];
          if (valores === undefined) {
            contagens[stage.codigo] = [];
            continue;
          }
          if (!Array.isArray(valores)) {
            throw ApiException.badRequest(`talhoes[${i}].contagens.${stage.codigo} deve ser uma lista.`);
          }
          contagens[stage.codigo] = valores.map((v) => {
            const n = Number(v);
            if (!Number.isFinite(n) || n < 0) {
              throw ApiException.badRequest(`talhoes[${i}].contagens.${stage.codigo} contém valor inválido.`, { valor: v });
            }
            return n;
          });
        }
        return { numero: talhao.numero ?? i + 1, nome: talhao.nome, contagens };
      });
      origem = 'payload';
    }

    const analise = this.mathEngine.computeCompleteAnalysis(plots, stages, { usarPlanilha100rx });
    const tempoMs = Number(process.hrtime.bigint() - inicio) / 1e6;
    return { origem, usarPlanilha100rx, calculadoEm: new Date().toISOString(), tempoMs: Math.round(tempoMs * 100) / 100, ...analise };
  }
}
