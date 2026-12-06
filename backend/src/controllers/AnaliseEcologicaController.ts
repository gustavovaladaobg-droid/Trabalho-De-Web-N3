import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CenarioService } from '../services/CenarioService';
import {
  LifeTableMathEngine,
  PlotInput,
  PlotLifeTable,
  RANKING_CRITERIOS,
  RankingCriterion,
  StageInput,
} from '../services/LifeTableMathEngine';
import { ApiException } from '../models/DomainModels';
import { CalcularAnaliseDto } from '../dto/CalcularAnaliseDto';

/**
 * POST /api/analise/calcular: executa o LifeTableMathEngine sobre um payload de fases e talhões
 * (ou sobre um cenário persistido, informando cenarioId).
 *
 * Consultas por cenário salvo no PostgreSQL (Abas 4, 5 e 6):
 *   GET /api/analise/cenarios/:id/matriz-k        RF012: kx e Ktotal por talhão, Σ, média, DP, EP e %K
 *   GET /api/analise/cenarios/:id/correlacao      RF013: matriz de Pearson (r, t, gl, p) e kx × Ktotal
 *   GET /api/analise/cenarios/:id/regressoes      RF014: ANOVA da regressão de cada kx sobre Ktotal
 *   GET /api/analise/cenarios/:id/estagio-critico RF015/RF016: inclinações bi, Σbi, flutuação e dispersão
 *   GET /api/analise/cenarios/:id/ranking         RF017/RF018: ranking de criticidade (?criterio=podoler|mi|potencial|r2)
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

  /** RF012: matriz transposta de kx e Ktotal com as linhas Σ, média, DP, EP e % de Ktotal. */
  @Get('cenarios/:id/matriz-k')
  async matrizK(@Param('id') id: string) {
    const { stages, tabelas } = await this.tabelasDoCenario(id);
    return { cenarioId: id, ...this.mathEngine.computeKSummaryStats(tabelas, stages) };
  }

  /** RF013: matriz de correlação de Pearson entre os estágios e Ktotal com teste t (gl = n - 2). */
  @Get('cenarios/:id/correlacao')
  async correlacao(@Param('id') id: string) {
    const { stages, tabelas } = await this.tabelasDoCenario(id);
    return { cenarioId: id, ...this.mathEngine.computeCorrelationMatrix(tabelas, stages) };
  }

  /** RF014: regressão linear simples kx = a + b·Ktotal com ANOVA completa. ?estagio=N3 filtra um estágio. */
  @Get('cenarios/:id/regressoes')
  async regressoes(@Param('id') id: string, @Query('estagio') estagio?: string) {
    const { stages, tabelas } = await this.tabelasDoCenario(id);
    const todas = this.mathEngine.computeStageRegressions(tabelas, stages);
    if (!estagio) return { cenarioId: id, regressoes: todas };
    const filtrada = todas.find((r) => r.codigo?.toLowerCase() === estagio.trim().toLowerCase());
    if (!filtrada) {
      throw ApiException.notFound(`Estágio imaturo "${estagio}" não existe no cenário ${id}.`, {
        estagiosDisponiveis: todas.map((r) => r.codigo),
      });
    }
    return { cenarioId: id, regressoes: [filtrada] };
  }

  /** RF015 e RF016: estágio crítico (Podoler & Rogers), Σbi, flutuação espacial e pontos de dispersão. */
  @Get('cenarios/:id/estagio-critico')
  async estagioCritico(@Param('id') id: string) {
    const { stages, tabelas } = await this.tabelasDoCenario(id);
    const resumo = this.mathEngine.computeKSummaryStats(tabelas, stages);
    return {
      cenarioId: id,
      ...this.mathEngine.computeCriticalStageAnalysis(tabelas, stages),
      flutuacao: this.mathEngine.computeFluctuationSeries(tabelas, stages),
      dispersao: resumo.estagios.map((e) => ({
        codigo: e.codigo,
        label: e.label,
        pontos: resumo.talhoes.map((t, i) => ({ talhao: t.numero, kTotal: resumo.kTotal.valores[i], kx: e.valores[i] })),
      })),
    };
  }

  /** RF017/RF018: ranking de criticidade dos estágios (1º ao Nº lugar) no critério informado. */
  @Get('cenarios/:id/ranking')
  async ranking(@Param('id') id: string, @Query('criterio') criterio?: string) {
    const escolhido = (criterio?.trim().toLowerCase() || 'podoler') as RankingCriterion;
    if (!RANKING_CRITERIOS.includes(escolhido)) {
      throw ApiException.badRequest(`Critério "${criterio}" inválido.`, { criteriosValidos: RANKING_CRITERIOS });
    }
    const { stages, tabelas } = await this.tabelasDoCenario(id);
    const media = this.mathEngine.computeMeanLifeTable(tabelas, stages);
    const resumo = this.mathEngine.computeKSummaryStats(tabelas, stages);
    const analise = this.mathEngine.computeCriticalStageAnalysis(tabelas, stages);
    return { cenarioId: id, ...this.mathEngine.computeCriticalityRanking(media, resumo, analise, escolhido) };
  }

  private async tabelasDoCenario(id: string): Promise<{ stages: StageInput[]; tabelas: PlotLifeTable[] }> {
    const cenario = await this.cenarioService.buscarCenario(id);
    const stages = this.cenarioService.paraStages(cenario);
    const tabelas = this.mathEngine.computeAllPlotTables(this.cenarioService.paraPlots(cenario), stages);
    return { stages, tabelas };
  }
}
