/* =========================================================================================
 * LifeTableMathEngine: motor matemático e estatístico da Tabela de Vida Ecológica.
 *
 * Convenção de contagem (planilha dados.xlsx / Pereira et al., 2018):
 *   - a contagem de cada fase imatura x é o número de indivíduos que morreram naquela fase;
 *   - a contagem da fase terminal (Adulto) é o número de sobreviventes;
 *   - soma_x = Σ amostras da fase x (RN010);
 *   - Lx = Σ soma_y para y >= x (vivos no início da fase), logo dx = soma_x = Lx - Lx+1.
 *
 * Proteções de RN016: log10(0) e divisões por zero resultam em 0 de forma determinística.
 * ========================================================================================= */

import { Injectable } from '@nestjs/common';

export interface StageInput {
  codigo: string;
  label: string;
  isInitial?: boolean;
  isTerminal?: boolean;
}

export interface PlotInput {
  numero: number;
  nome?: string;
  contagens: Record<string, number[]>;
}

export interface LifeTableOptions {
  /** true = convenção da planilha: 100rx = dx / L0 do Talhão 1 (referência estática). */
  usarPlanilha100rx?: boolean;
  /** L0 de referência para o modo planilha (normalmente o L0 do Talhão 1). */
  referenciaL0?: number;
}

export interface StageLifeRow {
  codigo: string;
  label: string;
  isInitial: boolean;
  isTerminal: boolean;
  soma: number;
  Lx: number;
  dx: number | null;
  lxPct: number;
  q100: number | null;
  r100: number | null;
  Sx: number | null;
  kx: number | null;
  lx1000: number;
  dx1000: number | null;
  q100Std: number | null;
  r100Std: number | null;
  mmStd: number | null;
  kStd: number | null;
}

export interface PlotLifeTable {
  numero: number;
  nome: string;
  valido: boolean;
  referenciaL0: number;
  rows: StageLifeRow[];
  L0: number;
  adultos: number;
  somaDx: number;
  mortalidadeTotal: number;
  kTotal: number;
  estagioMaiorK: { codigo: string; label: string; kx: number } | null;
}

export interface MeanLifeRow {
  codigo: string;
  label: string;
  isInitial: boolean;
  isTerminal: boolean;
  lxMedia: number;
  lxDp: number;
  lxEp: number;
  dxMedia: number | null;
  dxDp: number | null;
  dxEp: number | null;
  lxPct: number;
  q100: number | null;
  r100: number | null;
  Sx: number | null;
  kx: number | null;
  mi: number | null;
  miPct: number | null;
  aumentoPop: number | null;
}

export interface MeanLifeTable {
  n: number;
  talhoesExcluidos: number[];
  rows: MeanLifeRow[];
  mortalidadeTotalMedia: number;
  mortalidadeTotalDp: number;
  mortalidadeTotalEp: number;
  kTotalMedio: number;
  kTotalMedioTalhoes: number;
  sobrevivenciaGlobal: number;
  somaDx: number;
  somaR100: number;
  estagioMaiorK: { codigo: string; label: string; valor: number } | null;
  estagioMaiorMI: { codigo: string; label: string; valor: number; pct: number } | null;
}

export interface KStageStats {
  codigo: string;
  label: string;
  valores: number[];
  soma: number;
  media: number;
  dp: number;
  ep: number;
  pctK: number;
}

export interface KSummaryStats {
  n: number;
  talhoes: Array<{ numero: number; nome: string; k: Record<string, number>; kTotal: number; estagioMaiorK: string | null }>;
  estagios: KStageStats[];
  kTotal: Omit<KStageStats, 'codigo' | 'label' | 'pctK'> & { pctK: number };
  talhaoMenorK: { numero: number; kTotal: number } | null;
  talhaoMaiorK: { numero: number; kTotal: number } | null;
}

export type Significancia = '**' | '*' | 'ns';

export interface CorrelationCell {
  r: number;
  t: number;
  gl: number;
  p: number;
  /** ** = significativo a 1%, * = significativo a 5%, ns = não significativo. */
  significancia: Significancia;
}

export interface CorrelationWithK {
  codigo: string;
  label: string;
  r: number;
  r2: number;
  t: number;
  gl: number;
  p: number;
  significancia: Significancia;
}

export interface CorrelationMatrix {
  n: number;
  variaveis: Array<{ codigo: string; label: string }>;
  matriz: CorrelationCell[][];
  /** Cada kx contra Ktotal (tabela r, R², t, gl, p da Aba 5). */
  comK: CorrelationWithK[];
}

export interface AnovaRegressionResult {
  codigo?: string;
  label?: string;
  xLabel: string;
  yLabel: string;
  n: number;
  a: number;
  b: number;
  r: number;
  r2: number;
  r2Ajustado: number;
  erroPadraoEstimativa: number;
  anova: {
    regressao: { gl: number; sq: number; qm: number; f: number; p: number };
    residuo: { gl: number; sq: number; qm: number };
    total: { gl: number; sq: number };
  };
  coeficientes: {
    intersecao: { valor: number; erroPadrao: number; t: number; p: number; ic95: [number, number] };
    inclinacao: { valor: number; erroPadrao: number; t: number; p: number; ic95: [number, number] };
  };
}

export interface CriticalStageAnalysis {
  n: number;
  somaB: number;
  estagios: Array<{
    codigo: string;
    label: string;
    b: number;
    a: number;
    r: number;
    r2: number;
    p: number;
    f: number;
    pF: number;
    ic95b: [number, number];
    significativo: boolean;
    significancia: Significancia;
  }>;
  critico: {
    codigo: string;
    label: string;
    b: number;
    a: number;
    r: number;
    r2: number;
    p: number;
    f: number;
    ic95b: [number, number];
    significativo: boolean;
  } | null;
}

/** Séries da flutuação espacial de kx e Ktotal ao longo dos talhões (Varley & Gradwell, 1960). */
export interface FluctuationSeries {
  talhoes: number[];
  kTotal: number[];
  series: Array<{ codigo: string; label: string; valores: number[]; r: number }>;
}

/** RF018: critérios de ordenação do Ranking de Criticidade (Aba 7). */
export type RankingCriterion = 'podoler' | 'mi' | 'potencial' | 'r2';
export const RANKING_CRITERIOS: RankingCriterion[] = ['podoler', 'mi', 'potencial', 'r2'];
export type ClasseCriticidade = 'chave' | 'secundario' | 'estavel';

/** RF017: estágio imaturo classificado (1º ao Nº lugar) com os indicadores das Abas 3 a 6. */
export interface RankedStage {
  posicao: number;
  codigo: string;
  label: string;
  score: number;
  valorCriterio: number;
  b: number;
  ic95b: [number, number];
  r: number;
  r2: number;
  f: number;
  p: number;
  significativo: boolean;
  significancia: Significancia;
  kMedio: number;
  kEp: number;
  mi: number;
  miPct: number;
  q100: number;
  sx: number;
  potencial: number | null;
  aumentoPop: number;
  classe: ClasseCriticidade;
  justificativa: string;
}

export interface CriticalityRanking {
  criterio: RankingCriterion;
  n: number;
  fatorChave: { codigo: string; label: string; b: number; p: number; significativo: boolean } | null;
  estagios: RankedStage[];
  recomendacao: string;
}

export interface CompleteAnalysis {
  tabelasPorTalhao: PlotLifeTable[];
  tabelaMedia: MeanLifeTable;
  kSummary: KSummaryStats;
  correlacao: CorrelationMatrix;
  regressoes: AnovaRegressionResult[];
  estagioCritico: CriticalStageAnalysis;
  flutuacao: FluctuationSeries;
  /** RF017: ranking de criticidade pelo critério padrão (Podoler & Rogers). */
  ranking: CriticalityRanking;
}

@Injectable()
export class LifeTableMathEngine {
  // -------------------------------------------------------------------------------------
  // Tabela de vida por talhão (RF010)
  // -------------------------------------------------------------------------------------

  computeLifeTableForPlot(plot: PlotInput, stages: StageInput[], options: LifeTableOptions = {}): PlotLifeTable {
    const fases = this.normalizarFases(stages);
    const somas = fases.map((fase) => this.somar(plot.contagens[fase.codigo]));

    const Lx: number[] = new Array(fases.length).fill(0);
    let acumulado = 0;
    for (let i = fases.length - 1; i >= 0; i--) {
      acumulado += somas[i];
      Lx[i] = acumulado;
    }

    const L0 = Lx[0] ?? 0;
    const adultos = fases.length > 0 ? Lx[fases.length - 1] : 0;
    const referencia = options.usarPlanilha100rx && (options.referenciaL0 ?? 0) > 0 ? (options.referenciaL0 as number) : L0;

    let kTotal = 0;
    let maior: { codigo: string; label: string; kx: number } | null = null;

    const rows: StageLifeRow[] = fases.map((fase, i) => {
      const lx1000 = this.div(Lx[i], L0) * 1000;
      if (fase.isTerminal) {
        return {
          codigo: fase.codigo,
          label: fase.label,
          isInitial: fase.isInitial,
          isTerminal: true,
          soma: somas[i],
          Lx: Lx[i],
          dx: null,
          lxPct: this.div(Lx[i], L0) * 100,
          q100: null,
          r100: null,
          Sx: null,
          kx: null,
          lx1000,
          dx1000: null,
          q100Std: null,
          r100Std: null,
          mmStd: null,
          kStd: null,
        };
      }

      const LxProx = Lx[i + 1];
      const dx = Lx[i] - LxProx;
      const kx = this.logRatio(Lx[i], LxProx);
      const dx1000 = this.div(dx, L0) * 1000;
      const lxProx1000 = this.div(LxProx, L0) * 1000;
      const q100Std = this.div(dx1000, lx1000) * 100;

      kTotal += kx;
      if (kx > 0 && (maior === null || kx > maior.kx)) {
        maior = { codigo: fase.codigo, label: fase.label, kx };
      }

      return {
        codigo: fase.codigo,
        label: fase.label,
        isInitial: fase.isInitial,
        isTerminal: false,
        soma: somas[i],
        Lx: Lx[i],
        dx,
        lxPct: this.div(Lx[i], L0) * 100,
        q100: this.div(dx, Lx[i]) * 100,
        r100: this.div(dx, referencia) * 100,
        Sx: this.div(LxProx, Lx[i]),
        kx,
        lx1000,
        dx1000,
        q100Std,
        r100Std: dx1000 / 10,
        mmStd: q100Std,
        kStd: this.logRatio(lx1000, lxProx1000),
      };
    });

    return {
      numero: plot.numero,
      nome: plot.nome ?? `Talhão ${plot.numero}`,
      valido: L0 > 0,
      referenciaL0: referencia,
      rows,
      L0,
      adultos,
      somaDx: L0 - adultos,
      mortalidadeTotal: this.div(L0 - adultos, L0) * 100,
      kTotal,
      estagioMaiorK: maior,
    };
  }

  computeAllPlotTables(plots: PlotInput[], stages: StageInput[], options: LifeTableOptions = {}): PlotLifeTable[] {
    const ordenados = [...plots].sort((a, b) => a.numero - b.numero);
    let referenciaL0 = options.referenciaL0;
    if (options.usarPlanilha100rx && referenciaL0 === undefined && ordenados.length > 0) {
      referenciaL0 = this.computeLifeTableForPlot(ordenados[0], stages).L0;
    }
    return ordenados.map((plot) => this.computeLifeTableForPlot(plot, stages, { ...options, referenciaL0 }));
  }

  // -------------------------------------------------------------------------------------
  // Tabela de vida média e Mortalidade Indispensável (RF011)
  // -------------------------------------------------------------------------------------

  computeMeanLifeTable(tables: PlotLifeTable[], stages: StageInput[]): MeanLifeTable {
    const fases = this.normalizarFases(stages);
    const validas = tables.filter((t) => t.valido);
    const n = validas.length;

    const lxMedias = fases.map((_, i) => this.mean(validas.map((t) => t.rows[i]?.lx1000 ?? 0)));
    const lFinal = lxMedias.length > 0 ? lxMedias[lxMedias.length - 1] : 0;
    const l0 = lxMedias[0] ?? 0;

    const rows: MeanLifeRow[] = fases.map((fase, i) => {
      const lxValores = validas.map((t) => t.rows[i]?.lx1000 ?? 0);
      const lxDp = this.sampleSd(lxValores);
      const base = {
        codigo: fase.codigo,
        label: fase.label,
        isInitial: fase.isInitial,
        isTerminal: fase.isTerminal,
        lxMedia: lxMedias[i],
        lxDp,
        lxEp: this.standardError(lxDp, n),
        lxPct: this.div(lxMedias[i], l0) * 100,
      };
      if (fase.isTerminal) {
        return { ...base, dxMedia: null, dxDp: null, dxEp: null, q100: null, r100: null, Sx: null, kx: null, mi: null, miPct: null, aumentoPop: null };
      }
      const dxValores = validas.map((t) => t.rows[i]?.dx1000 ?? 0);
      const dxMedia = this.mean(dxValores);
      const dxDp = this.sampleSd(dxValores);
      const q100 = this.div(dxMedia, lxMedias[i]) * 100;
      const fator = q100 < 100 ? q100 / (100 - q100) : 0;
      const mi = lFinal * fator;
      return {
        ...base,
        dxMedia,
        dxDp,
        dxEp: this.standardError(dxDp, n),
        q100,
        r100: dxMedia / 10,
        Sx: this.div(lxMedias[i + 1], lxMedias[i]),
        kx: this.logRatio(lxMedias[i], lxMedias[i + 1]),
        mi,
        miPct: this.div(mi, l0) * 100,
        aumentoPop: fator * 100,
      };
    });

    const imaturas = rows.filter((row) => !row.isTerminal);
    const mortalidades = validas.map((t) => t.mortalidadeTotal);
    const mortalidadeTotalDp = this.sampleSd(mortalidades);

    let estagioMaiorK: MeanLifeTable['estagioMaiorK'] = null;
    let estagioMaiorMI: MeanLifeTable['estagioMaiorMI'] = null;
    for (const row of imaturas) {
      if ((row.kx ?? 0) > 0 && (estagioMaiorK === null || (row.kx ?? 0) > estagioMaiorK.valor)) {
        estagioMaiorK = { codigo: row.codigo, label: row.label, valor: row.kx ?? 0 };
      }
      if ((row.mi ?? 0) > 0 && (estagioMaiorMI === null || (row.mi ?? 0) > estagioMaiorMI.valor)) {
        estagioMaiorMI = { codigo: row.codigo, label: row.label, valor: row.mi ?? 0, pct: row.miPct ?? 0 };
      }
    }

    return {
      n,
      talhoesExcluidos: tables.filter((t) => !t.valido).map((t) => t.numero),
      rows,
      mortalidadeTotalMedia: this.mean(mortalidades),
      mortalidadeTotalDp,
      mortalidadeTotalEp: this.standardError(mortalidadeTotalDp, n),
      kTotalMedio: imaturas.reduce((acc, row) => acc + (row.kx ?? 0), 0),
      kTotalMedioTalhoes: this.mean(validas.map((t) => t.kTotal)),
      sobrevivenciaGlobal: this.div(lFinal, l0) * 100,
      somaDx: imaturas.reduce((acc, row) => acc + (row.dxMedia ?? 0), 0),
      somaR100: imaturas.reduce((acc, row) => acc + (row.r100 ?? 0), 0),
      estagioMaiorK,
      estagioMaiorMI,
    };
  }

  // -------------------------------------------------------------------------------------
  // Matriz de kx, Ktotal, média, desvio padrão e erro padrão (RF012)
  // -------------------------------------------------------------------------------------

  computeKSummaryStats(tables: PlotLifeTable[], stages: StageInput[]): KSummaryStats {
    const fases = this.normalizarFases(stages).filter((fase) => !fase.isTerminal);
    const validas = tables.filter((t) => t.valido);
    const n = validas.length;

    const talhoes = validas.map((t) => {
      const k: Record<string, number> = {};
      for (const row of t.rows) {
        if (!row.isTerminal) k[row.codigo] = row.kx ?? 0;
      }
      return { numero: t.numero, nome: t.nome, k, kTotal: t.kTotal, estagioMaiorK: t.estagioMaiorK?.codigo ?? null };
    });

    const kTotais = talhoes.map((t) => t.kTotal);
    const mediaK = this.mean(kTotais);
    const dpK = this.sampleSd(kTotais);

    const estagios: KStageStats[] = fases.map((fase) => {
      const valores = talhoes.map((t) => t.k[fase.codigo] ?? 0);
      const media = this.mean(valores);
      const dp = this.sampleSd(valores);
      return {
        codigo: fase.codigo,
        label: fase.label,
        valores,
        soma: this.somar(valores),
        media,
        dp,
        ep: this.standardError(dp, n),
        pctK: this.div(media, mediaK) * 100,
      };
    });

    const ordenadosPorK = [...talhoes].sort((a, b) => a.kTotal - b.kTotal);
    return {
      n,
      talhoes,
      estagios,
      kTotal: {
        valores: kTotais,
        soma: this.somar(kTotais),
        media: mediaK,
        dp: dpK,
        ep: this.standardError(dpK, n),
        pctK: n > 0 ? 100 : 0,
      },
      talhaoMenorK: ordenadosPorK.length > 0 ? { numero: ordenadosPorK[0].numero, kTotal: ordenadosPorK[0].kTotal } : null,
      talhaoMaiorK:
        ordenadosPorK.length > 0
          ? { numero: ordenadosPorK[ordenadosPorK.length - 1].numero, kTotal: ordenadosPorK[ordenadosPorK.length - 1].kTotal }
          : null,
    };
  }

  // -------------------------------------------------------------------------------------
  // Correlação de Pearson com teste t (RF013)
  // -------------------------------------------------------------------------------------

  computeCorrelationMatrix(tables: PlotLifeTable[], stages: StageInput[]): CorrelationMatrix {
    const resumo = this.computeKSummaryStats(tables, stages);
    const variaveis = [
      ...resumo.estagios.map((e) => ({ codigo: e.codigo, label: e.label, valores: e.valores })),
      { codigo: 'K', label: 'K total', valores: resumo.kTotal.valores },
    ];
    const matriz = variaveis.map((vi) =>
      variaveis.map((vj) => {
        const r = vi === vj ? 1 : this.pearson(vi.valores, vj.valores);
        return this.correlationTest(r, vi.valores.length);
      }),
    );
    const ultima = matriz.length - 1;
    const comK: CorrelationWithK[] = resumo.estagios.map((e, i) => {
      const cel = matriz[ultima][i];
      return { codigo: e.codigo, label: e.label, r: cel.r, r2: cel.r * cel.r, t: cel.t, gl: cel.gl, p: cel.p, significancia: cel.significancia };
    });
    return { n: resumo.n, variaveis: variaveis.map(({ codigo, label }) => ({ codigo, label })), matriz, comK };
  }

  // -------------------------------------------------------------------------------------
  // Regressão linear simples com ANOVA completa (RF014)
  // -------------------------------------------------------------------------------------

  linearRegressionAnova(x: number[], y: number[], xLabel = 'X', yLabel = 'Y'): AnovaRegressionResult {
    const n = Math.min(x.length, y.length);
    const xs = x.slice(0, n);
    const ys = y.slice(0, n);
    const mx = this.mean(xs);
    const my = this.mean(ys);
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (xs[i] - mx) ** 2;
      syy += (ys[i] - my) ** 2;
      sxy += (xs[i] - mx) * (ys[i] - my);
    }

    const b = sxx > 0 ? sxy / sxx : 0;
    const a = my - b * mx;
    const sqReg = sxx > 0 ? (sxy * sxy) / sxx : 0;
    const sqTot = syy;
    const sqRes = Math.max(sqTot - sqReg, 0);
    const glReg = 1;
    const glRes = Math.max(n - 2, 0);
    const qmReg = sqReg / glReg;
    const qmRes = glRes > 0 ? sqRes / glRes : 0;
    const f = qmRes > 0 ? qmReg / qmRes : 0;
    const pF = qmRes > 0 && glRes > 0 ? this.fUpperTailP(f, glReg, glRes) : 1;
    const r2 = sqTot > 0 ? sqReg / sqTot : 0;
    const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
    const se = Math.sqrt(qmRes);
    const seB = sxx > 0 ? se / Math.sqrt(sxx) : 0;
    const seA = n > 0 && sxx > 0 ? se * Math.sqrt(1 / n + (mx * mx) / sxx) : 0;
    const tB = seB > 0 ? b / seB : 0;
    const tA = seA > 0 ? a / seA : 0;
    const tCrit = glRes > 0 ? this.studentTQuantile(0.975, glRes) : 0;

    return {
      xLabel,
      yLabel,
      n,
      a,
      b,
      r,
      r2,
      r2Ajustado: n > 2 ? 1 - ((1 - r2) * (n - 1)) / (n - 2) : 0,
      erroPadraoEstimativa: se,
      anova: {
        regressao: { gl: glReg, sq: sqReg, qm: qmReg, f, p: pF },
        residuo: { gl: glRes, sq: sqRes, qm: qmRes },
        total: { gl: Math.max(n - 1, 0), sq: sqTot },
      },
      coeficientes: {
        intersecao: {
          valor: a,
          erroPadrao: seA,
          t: tA,
          p: glRes > 0 && seA > 0 ? this.studentTTwoTailedP(tA, glRes) : 1,
          ic95: [a - tCrit * seA, a + tCrit * seA],
        },
        inclinacao: {
          valor: b,
          erroPadrao: seB,
          t: tB,
          p: glRes > 0 && seB > 0 ? this.studentTTwoTailedP(tB, glRes) : 1,
          ic95: [b - tCrit * seB, b + tCrit * seB],
        },
      },
    };
  }

  /** Regressão de cada kx (Y) em função de Ktotal (X), como na planilha. */
  computeStageRegressions(tables: PlotLifeTable[], stages: StageInput[]): AnovaRegressionResult[] {
    const resumo = this.computeKSummaryStats(tables, stages);
    return resumo.estagios.map((estagio) => ({
      codigo: estagio.codigo,
      label: estagio.label,
      ...this.linearRegressionAnova(resumo.kTotal.valores, estagio.valores, 'K total', `k ${estagio.codigo}`),
    }));
  }

  // -------------------------------------------------------------------------------------
  // Estágio crítico (Podoler & Rogers, 1975): maior inclinação b de kx sobre Ktotal
  // -------------------------------------------------------------------------------------

  /**
   * Estágio crítico = maior b positivo entre os estágios cuja correlação com Ktotal é
   * significativa (teste t, p < 0,05). Sem nenhum estágio significativo, vale o maior b.
   */
  computeCriticalStageAnalysis(tables: PlotLifeTable[], stages: StageInput[]): CriticalStageAnalysis {
    const resumo = this.computeKSummaryStats(tables, stages);
    const estagios: CriticalStageAnalysis['estagios'] = resumo.estagios.map((estagio) => {
      const reg = this.linearRegressionAnova(resumo.kTotal.valores, estagio.valores);
      const teste = this.correlationTest(reg.r, resumo.n);
      return {
        codigo: estagio.codigo,
        label: estagio.label,
        b: reg.b,
        a: reg.a,
        r: reg.r,
        r2: reg.r2,
        p: teste.p,
        f: reg.anova.regressao.f,
        pF: reg.anova.regressao.p,
        ic95b: reg.coeficientes.inclinacao.ic95,
        significativo: reg.r > 0 && teste.p < 0.05,
        significancia: teste.significancia,
      };
    });

    type Estagio = CriticalStageAnalysis['estagios'][number];
    const escolher = (candidatos: Estagio[]) =>
      candidatos.reduce<Estagio | null>((melhor, e) => (e.b > 0 && (melhor === null || e.b > melhor.b) ? e : melhor), null);

    let critico: CriticalStageAnalysis['critico'] = null;
    if (resumo.n >= 2) {
      const e = escolher(estagios.filter((x) => x.significativo)) ?? escolher(estagios);
      if (e) {
        critico = { codigo: e.codigo, label: e.label, b: e.b, a: e.a, r: e.r, r2: e.r2, p: e.p, f: e.f, ic95b: e.ic95b, significativo: e.significativo };
      }
    }
    return { n: resumo.n, somaB: estagios.reduce((acc, e) => acc + e.b, 0), estagios, critico };
  }

  /** RF015: séries de kx e Ktotal por talhão para o gráfico de flutuação de Varley & Gradwell. */
  computeFluctuationSeries(tables: PlotLifeTable[], stages: StageInput[]): FluctuationSeries {
    const resumo = this.computeKSummaryStats(tables, stages);
    return {
      talhoes: resumo.talhoes.map((t) => t.numero),
      kTotal: resumo.kTotal.valores,
      series: resumo.estagios.map((e) => ({
        codigo: e.codigo,
        label: e.label,
        valores: e.valores,
        r: this.pearson(resumo.kTotal.valores, e.valores),
      })),
    };
  }

  computeCompleteAnalysis(plots: PlotInput[], stages: StageInput[], options: LifeTableOptions = {}): CompleteAnalysis {
    const tabelasPorTalhao = this.computeAllPlotTables(plots, stages, options);
    const tabelaMedia = this.computeMeanLifeTable(tabelasPorTalhao, stages);
    const kSummary = this.computeKSummaryStats(tabelasPorTalhao, stages);
    const estagioCritico = this.computeCriticalStageAnalysis(tabelasPorTalhao, stages);
    return {
      tabelasPorTalhao,
      tabelaMedia,
      kSummary,
      correlacao: this.computeCorrelationMatrix(tabelasPorTalhao, stages),
      regressoes: this.computeStageRegressions(tabelasPorTalhao, stages),
      estagioCritico,
      flutuacao: this.computeFluctuationSeries(tabelasPorTalhao, stages),
      ranking: this.computeCriticalityRanking(tabelaMedia, kSummary, estagioCritico, 'podoler'),
    };
  }

  // -------------------------------------------------------------------------------------
  // Ranking de criticidade (RF017/RF018)
  // -------------------------------------------------------------------------------------

  /**
   * Classifica os estágios imaturos do 1º (mais crítico) ao Nº lugar segundo um dos 4 critérios:
   * podoler (bi significativo, empate por r), mi (%MIx), potencial (1/Sx, aumento %) e r2 (R², empate por F).
   * Score = valor do critério relativo ao 1º colocado (0..100%).
   */
  computeCriticalityRanking(
    media: MeanLifeTable,
    resumo: KSummaryStats,
    analise: CriticalStageAnalysis,
    criterio: RankingCriterion,
  ): CriticalityRanking {
    const criticoCodigo = analise.critico?.codigo ?? null;

    const base = media.rows
      .filter((row) => !row.isTerminal)
      .map((row) => {
        const reg = analise.estagios.find((e) => e.codigo === row.codigo);
        const k = resumo.estagios.find((e) => e.codigo === row.codigo);
        const b = reg?.b ?? 0;
        const significativo = reg?.significativo ?? false;
        const sx = row.Sx ?? 0;
        const classe: ClasseCriticidade =
          row.codigo === criticoCodigo ? 'chave' : significativo && b > 0 ? 'secundario' : 'estavel';
        return {
          codigo: row.codigo,
          label: row.label,
          b,
          ic95b: reg?.ic95b ?? ([0, 0] as [number, number]),
          r: reg?.r ?? 0,
          r2: reg?.r2 ?? 0,
          f: reg?.f ?? 0,
          p: reg?.p ?? 1,
          significativo,
          significancia: reg?.significancia ?? ('ns' as const),
          kMedio: k?.media ?? row.kx ?? 0,
          kEp: k?.ep ?? 0,
          mi: row.mi ?? 0,
          miPct: row.miPct ?? 0,
          q100: row.q100 ?? 0,
          sx,
          potencial: sx > 0 ? 1 / sx : null,
          aumentoPop: row.aumentoPop ?? 0,
          classe,
        };
      });

    const valor = (e: (typeof base)[number]): number => {
      switch (criterio) {
        case 'podoler':
          return e.b;
        case 'mi':
          return e.miPct;
        case 'potencial':
          return e.aumentoPop;
        case 'r2':
          return e.r2;
      }
    };

    const ordenados = [...base].sort((x, y) => {
      if (criterio === 'podoler') {
        const sx = x.significativo && x.b > 0 ? 1 : 0;
        const sy = y.significativo && y.b > 0 ? 1 : 0;
        if (sx !== sy) return sy - sx;
        if (y.b !== x.b) return y.b - x.b;
        return y.r - x.r;
      }
      if (criterio === 'r2' && y.r2 === x.r2) return y.f - x.f;
      return valor(y) - valor(x);
    });

    const maximo = Math.max(0, ...ordenados.map(valor));
    const estagios: RankedStage[] = ordenados.map((e, i) => {
      const v = valor(e);
      const score = maximo > 0 ? Math.max(0, Math.min(100, (Math.max(v, 0) / maximo) * 100)) : 0;
      const parcial = { ...e, posicao: i + 1, score, valorCriterio: v };
      return { ...parcial, justificativa: this.justificarRanking(parcial, criterio) };
    });

    const fatorChave = analise.critico
      ? {
          codigo: analise.critico.codigo,
          label: analise.critico.label,
          b: analise.critico.b,
          p: analise.critico.p,
          significativo: analise.critico.significativo,
        }
      : null;

    return { criterio, n: analise.n, fatorChave, estagios, recomendacao: this.recomendarManejo(estagios, criterio, media) };
  }

  private fmtRanking(valor: number, casas = 3): string {
    return Number.isFinite(valor) ? valor.toFixed(casas) : '–';
  }

  private nomeEstagio(e: { label: string; codigo: string }): string {
    return e.label.includes(`(${e.codigo})`) ? e.label : `${e.label} (${e.codigo})`;
  }

  private justificarRanking(e: Omit<RankedStage, 'justificativa'>, criterio: RankingCriterion): string {
    const sig = e.significativo ? `significativa (p = ${this.fmtRanking(e.p, 4)})` : `não significativa (p = ${this.fmtRanking(e.p, 4)})`;
    switch (criterio) {
      case 'podoler':
        if (e.b <= 0) return `Inclinação nula ou negativa (b = ${this.fmtRanking(e.b)}): a mortalidade desta fase não acompanha a variação de K total.`;
        return e.significativo
          ? `Regressão ${sig} com b = ${this.fmtRanking(e.b)} e r = ${this.fmtRanking(e.r)}: a fase responde por ${this.fmtRanking(e.b * 100, 1)}% da variação de K total entre talhões.`
          : `b = ${this.fmtRanking(e.b)} com regressão ${sig}: contribuição indicativa, sem evidência estatística a 5%.`;
      case 'mi':
        return `Mortalidade indispensável de ${this.fmtRanking(e.miPct, 2)}% da coorte inicial: indivíduos que deixariam de morrer se a fase fosse protegida.`;
      case 'potencial':
        return e.potencial === null
          ? 'Sobrevivência nula na fase (Sx = 0): potencial de aumento indeterminado.'
          : `Sem a mortalidade da fase (100qx = ${this.fmtRanking(e.q100, 2)}%), a população adulta seria multiplicada por ${this.fmtRanking(e.potencial, 3)} (+${this.fmtRanking(e.aumentoPop, 1)}%).`;
      case 'r2':
        return `R² = ${this.fmtRanking(e.r2)} (F = ${this.fmtRanking(e.f, 2)}, ${sig}): ${this.fmtRanking(e.r2 * 100, 1)}% da variação de kx é explicada por K total.`;
    }
  }

  private recomendarManejo(estagios: RankedStage[], criterio: RankingCriterion, media: MeanLifeTable): string {
    const [primeiro, segundo] = estagios;
    if (!primeiro) return 'Sem estágios imaturos com dados suficientes para orientar o manejo.';
    const p1 = this.nomeEstagio(primeiro);
    const p2 = segundo ? this.nomeEstagio(segundo) : null;
    const complemento = p2 ? ` Em seguida, monitore ${p2}, 2º colocado neste critério.` : '';
    switch (criterio) {
      case 'podoler':
        return primeiro.significativo && primeiro.b > 0
          ? `${p1} é o fator-chave (b = ${this.fmtRanking(primeiro.b)}, p = ${this.fmtRanking(primeiro.p, 4)}): é nesta fase que a mortalidade natural mais regula a população. ` +
              `Preserve e potencialize os agentes que atuam sobre ela (inimigos naturais, entomopatógenos) e evite inseticidas de amplo espectro que eliminem esse controle.${complemento}`
          : `Nenhuma regressão foi significativa a 5% com ${media.n} talhões; ${p1} tem a maior inclinação (b = ${this.fmtRanking(primeiro.b)}), mas o diagnóstico é indicativo. ` +
              `Amplie a amostragem (mais talhões ou safras) antes de concentrar o manejo nesta fase.${complemento}`;
      case 'mi':
        return `${p1} concentra a maior mortalidade indispensável (${this.fmtRanking(primeiro.miPct, 2)}% da coorte): os fatores que já matam nesta fase são os mais valiosos para o MIP e não devem ser substituídos por controle químico.${complemento}`;
      case 'potencial':
        return `Se a mortalidade de ${p1} fosse suprimida, a população adulta aumentaria ${this.fmtRanking(primeiro.aumentoPop, 1)}%: esta é a fase em que a perda do controle natural traria o maior risco de surto. Priorize a conservação desse controle.${complemento}`;
      case 'r2':
        return `${p1} tem a regressão mais explicativa (R² = ${this.fmtRanking(primeiro.r2)}, F = ${this.fmtRanking(primeiro.f, 2)}): a mortalidade desta fase é a que melhor acompanha K total entre os talhões e serve de indicador para o monitoramento.${complemento}`;
    }
  }

  // -------------------------------------------------------------------------------------
  // Estatística básica e distribuições (t de Student e F de Snedecor)
  // -------------------------------------------------------------------------------------

  mean(values: number[]): number {
    return values.length > 0 ? this.somar(values) / values.length : 0;
  }

  sampleSd(values: number[]): number {
    if (values.length < 2) return 0;
    const m = this.mean(values);
    const ss = values.reduce((acc, v) => acc + (v - m) ** 2, 0);
    return Math.sqrt(ss / (values.length - 1));
  }

  standardError(sd: number, n: number): number {
    return n > 0 ? sd / Math.sqrt(n) : 0;
  }

  pearson(x: number[], y: number[]): number {
    const n = Math.min(x.length, y.length);
    if (n < 2) return 0;
    const mx = this.mean(x.slice(0, n));
    const my = this.mean(y.slice(0, n));
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
      sxy += (x[i] - mx) * (y[i] - my);
      sxx += (x[i] - mx) ** 2;
      syy += (y[i] - my) ** 2;
    }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  }

  correlationTest(r: number, n: number): CorrelationCell {
    const gl = Math.max(n - 2, 0);
    if (gl === 0) return { r, t: 0, gl, p: 1, significancia: 'ns' };
    if (Math.abs(r) >= 1) return { r, t: r > 0 ? Infinity : -Infinity, gl, p: 0, significancia: '**' };
    const t = r * Math.sqrt(gl / (1 - r * r));
    const p = this.studentTTwoTailedP(t, gl);
    return { r, t, gl, p, significancia: this.significancia(p) };
  }

  significancia(p: number): Significancia {
    return p < 0.01 ? '**' : p < 0.05 ? '*' : 'ns';
  }

  studentTTwoTailedP(t: number, df: number): number {
    if (!Number.isFinite(t)) return 0;
    return this.regularizedIncompleteBeta(df / (df + t * t), df / 2, 0.5);
  }

  fUpperTailP(f: number, d1: number, d2: number): number {
    if (f <= 0) return 1;
    if (!Number.isFinite(f)) return 0;
    return this.regularizedIncompleteBeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);
  }

  /** Quantil unilateral da t de Student por bisseção (usado no IC 95%). */
  studentTQuantile(prob: number, df: number): number {
    const alvo = 2 * (1 - prob);
    let lo = 0;
    let hi = 1000;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (this.studentTTwoTailedP(mid, df) > alvo) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  regularizedIncompleteBeta(x: number, a: number, b: number): number {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const lnBeta = this.logGamma(a + b) - this.logGamma(a) - this.logGamma(b);
    const front = Math.exp(lnBeta + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) {
      return (front * this.betaContinuedFraction(x, a, b)) / a;
    }
    return 1 - (front * this.betaContinuedFraction(1 - x, b, a)) / b;
  }

  logGamma(z: number): number {
    const g = 7;
    const c = [
      0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
    ];
    if (z < 0.5) {
      return Math.log(Math.PI / Math.sin(Math.PI * z)) - this.logGamma(1 - z);
    }
    const zz = z - 1;
    let x = c[0];
    for (let i = 1; i < g + 2; i++) x += c[i] / (zz + i);
    const t = zz + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
  }

  private betaContinuedFraction(x: number, a: number, b: number): number {
    const maxIter = 300;
    const eps = 3e-16;
    const fpmin = 1e-300;
    const qab = a + b;
    const qap = a + 1;
    const qam = a - 1;
    let c = 1;
    let d = 1 - (qab * x) / qap;
    if (Math.abs(d) < fpmin) d = fpmin;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= maxIter; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < fpmin) d = fpmin;
      c = 1 + aa / c;
      if (Math.abs(c) < fpmin) c = fpmin;
      d = 1 / d;
      h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < fpmin) d = fpmin;
      c = 1 + aa / c;
      if (Math.abs(c) < fpmin) c = fpmin;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < eps) break;
    }
    return h;
  }

  // -------------------------------------------------------------------------------------
  // Auxiliares de segurança numérica (RN016)
  // -------------------------------------------------------------------------------------

  private normalizarFases(stages: StageInput[]): Array<Required<StageInput>> {
    return stages.map((stage, i) => ({
      codigo: stage.codigo,
      label: stage.label,
      isInitial: i === 0,
      isTerminal: i === stages.length - 1,
    }));
  }

  private somar(values: number[] | undefined): number {
    if (!values) return 0;
    let total = 0;
    for (const v of values) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) total += n;
    }
    return total;
  }

  private div(numerador: number, denominador: number): number {
    return denominador > 0 && Number.isFinite(numerador) ? numerador / denominador : 0;
  }

  private logRatio(atual: number, proximo: number): number {
    return atual > 0 && proximo > 0 ? Math.log10(atual) - Math.log10(proximo) : 0;
  }
}
