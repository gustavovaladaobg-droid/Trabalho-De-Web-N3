/* =========================================================================================
 * life-table.math.ts: cálculos reativos da Tabela de Vida no frontend (mesmas fórmulas do
 * LifeTableMathEngine do backend), usados pelos computed() das abas 0 a 6.
 *
 * Convenção de contagem (planilha dados.xlsx / Pereira et al., 2018):
 *   contagem da fase imatura x = indivíduos mortos naquela fase; contagem do Adulto = sobreviventes.
 *   soma_x = Σ amostras (RN010); Lx = Σ soma_y (y >= x); dx = Lx - Lx+1.
 * RN016: log10(0) e divisões por zero resultam em 0.
 * ========================================================================================= */

import {
  AnovaRegressionResult,
  CorrelationCell,
  CorrelationMatrix,
  CriticalStageComparison,
  FluctuationSeries,
  KStageStats,
  KSummaryStats,
  MeanLifeRow,
  MeanLifeTable,
  PlotLifeTable,
  Significancia,
  StageLifeRow,
} from './life-table.models';

export interface StageInput {
  codigo: string;
  label: string;
}

export interface PlotInput {
  numero: number;
  nome?: string;
  contagens: Record<string, number[]>;
}

export interface LifeTableOptions {
  usarPlanilha100rx?: boolean;
  referenciaL0?: number;
}

// ---------------------------------------------------------------------------------------
// Tabela de vida por talhão
// ---------------------------------------------------------------------------------------

export function computeLifeTableForPlot(plot: PlotInput, stages: StageInput[], options: LifeTableOptions = {}): PlotLifeTable {
  const n = stages.length;
  const somas = stages.map((s) => somar(plot.contagens[s.codigo]));
  const Lx: number[] = new Array(n).fill(0);
  let acumulado = 0;
  for (let i = n - 1; i >= 0; i--) {
    acumulado += somas[i];
    Lx[i] = acumulado;
  }

  const L0 = Lx[0] ?? 0;
  const adultos = n > 0 ? Lx[n - 1] : 0;
  const referencia = options.usarPlanilha100rx && (options.referenciaL0 ?? 0) > 0 ? (options.referenciaL0 as number) : L0;

  let kTotal = 0;
  let maior: PlotLifeTable['estagioMaiorK'] = null;

  const rows: StageLifeRow[] = stages.map((stage, i) => {
    const isInitial = i === 0;
    const isTerminal = i === n - 1;
    const lx1000 = div(Lx[i], L0) * 1000;
    if (isTerminal) {
      return {
        codigo: stage.codigo,
        label: stage.label,
        isInitial,
        isTerminal,
        soma: somas[i],
        Lx: Lx[i],
        dx: null,
        lxPct: div(Lx[i], L0) * 100,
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
    const kx = logRatio(Lx[i], LxProx);
    const dx1000 = div(dx, L0) * 1000;
    const q100Std = div(dx1000, lx1000) * 100;
    kTotal += kx;
    if (kx > 0 && (maior === null || kx > maior.kx)) {
      maior = { codigo: stage.codigo, label: stage.label, kx };
    }
    return {
      codigo: stage.codigo,
      label: stage.label,
      isInitial,
      isTerminal,
      soma: somas[i],
      Lx: Lx[i],
      dx,
      lxPct: div(Lx[i], L0) * 100,
      q100: div(dx, Lx[i]) * 100,
      r100: div(dx, referencia) * 100,
      Sx: div(LxProx, Lx[i]),
      kx,
      lx1000,
      dx1000,
      q100Std,
      r100Std: dx1000 / 10,
      mmStd: q100Std,
      kStd: logRatio(lx1000, div(LxProx, L0) * 1000),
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
    mortalidadeTotal: div(L0 - adultos, L0) * 100,
    kTotal,
    estagioMaiorK: maior,
  };
}

/** Calcula todos os talhões; no modo planilha a referência de 100rx é o L0 do Talhão 1. */
export function computeAllPlotTables(plots: PlotInput[], stages: StageInput[], options: LifeTableOptions = {}): PlotLifeTable[] {
  const ordenados = [...plots].sort((a, b) => a.numero - b.numero);
  let referenciaL0 = options.referenciaL0;
  if (options.usarPlanilha100rx && referenciaL0 === undefined && ordenados.length > 0) {
    referenciaL0 = computeLifeTableForPlot(ordenados[0], stages).L0;
  }
  return ordenados.map((plot) => computeLifeTableForPlot(plot, stages, { ...options, referenciaL0 }));
}

// ---------------------------------------------------------------------------------------
// Tabela de vida média (base 1.000 ovos) e Mortalidade Indispensável
// ---------------------------------------------------------------------------------------

export function computeMeanLifeTable(tables: PlotLifeTable[], stages: StageInput[]): MeanLifeTable {
  const validas = tables.filter((t) => t.valido);
  const n = validas.length;
  const total = stages.length;
  const lxMedias = stages.map((_, i) => mean(validas.map((t) => t.rows[i]?.lx1000 ?? 0)));
  const lFinal = total > 0 ? lxMedias[total - 1] : 0;
  const l0 = lxMedias[0] ?? 0;

  const rows: MeanLifeRow[] = stages.map((stage, i) => {
    const isTerminal = i === total - 1;
    const lxDp = sampleSd(validas.map((t) => t.rows[i]?.lx1000 ?? 0));
    const base = {
      codigo: stage.codigo,
      label: stage.label,
      isInitial: i === 0,
      isTerminal,
      lxMedia: lxMedias[i],
      lxDp,
      lxEp: standardError(lxDp, n),
      lxPct: div(lxMedias[i], l0) * 100,
    };
    if (isTerminal) {
      return { ...base, dxMedia: null, dxDp: null, dxEp: null, q100: null, r100: null, Sx: null, kx: null, mi: null, miPct: null, aumentoPop: null };
    }
    const dxValores = validas.map((t) => t.rows[i]?.dx1000 ?? 0);
    const dxMedia = mean(dxValores);
    const dxDp = sampleSd(dxValores);
    const q100 = div(dxMedia, lxMedias[i]) * 100;
    const fator = q100 < 100 ? q100 / (100 - q100) : 0;
    const mi = lFinal * fator;
    return {
      ...base,
      dxMedia,
      dxDp,
      dxEp: standardError(dxDp, n),
      q100,
      r100: dxMedia / 10,
      Sx: div(lxMedias[i + 1], lxMedias[i]),
      kx: logRatio(lxMedias[i], lxMedias[i + 1]),
      mi,
      miPct: div(mi, l0) * 100,
      aumentoPop: fator * 100,
    };
  });

  const imaturas = rows.filter((r) => !r.isTerminal);
  const mortalidades = validas.map((t) => t.mortalidadeTotal);
  const mortalidadeTotalDp = sampleSd(mortalidades);

  let estagioMaiorK: MeanLifeTable['estagioMaiorK'] = null;
  let estagioMaiorMI: MeanLifeTable['estagioMaiorMI'] = null;
  for (const row of imaturas) {
    const k = row.kx ?? 0;
    const mi = row.mi ?? 0;
    if (k > 0 && (estagioMaiorK === null || k > estagioMaiorK.valor)) {
      estagioMaiorK = { codigo: row.codigo, label: row.label, valor: k };
    }
    if (mi > 0 && (estagioMaiorMI === null || mi > estagioMaiorMI.valor)) {
      estagioMaiorMI = { codigo: row.codigo, label: row.label, valor: mi, pct: row.miPct ?? 0 };
    }
  }

  return {
    n,
    talhoesExcluidos: tables.filter((t) => !t.valido).map((t) => t.numero),
    rows,
    mortalidadeTotalMedia: mean(mortalidades),
    mortalidadeTotalDp,
    mortalidadeTotalEp: standardError(mortalidadeTotalDp, n),
    kTotalMedio: imaturas.reduce((acc, r) => acc + (r.kx ?? 0), 0),
    kTotalMedioTalhoes: mean(validas.map((t) => t.kTotal)),
    sobrevivenciaGlobal: div(lFinal, l0) * 100,
    somaDx: imaturas.reduce((acc, r) => acc + (r.dxMedia ?? 0), 0),
    somaR100: imaturas.reduce((acc, r) => acc + (r.r100 ?? 0), 0),
    estagioMaiorK,
    estagioMaiorMI,
  };
}

// ---------------------------------------------------------------------------------------
// Matriz de kx e Ktotal por talhão com Σ, média, DP, EP e % de Ktotal (RF012)
// ---------------------------------------------------------------------------------------

export function computeKSummaryStats(tables: PlotLifeTable[], stages: StageInput[]): KSummaryStats {
  const validas = tables.filter((t) => t.valido);
  const n = validas.length;
  const imaturas = stages.slice(0, Math.max(stages.length - 1, 0));

  const talhoes = validas.map((t) => {
    const k: Record<string, number> = {};
    for (const row of t.rows) {
      if (!row.isTerminal) k[row.codigo] = row.kx ?? 0;
    }
    return { numero: t.numero, nome: t.nome, k, kTotal: t.kTotal, estagioMaiorK: t.estagioMaiorK?.codigo ?? null };
  });

  const kTotais = talhoes.map((t) => t.kTotal);
  const mediaK = mean(kTotais);
  const dpK = sampleSd(kTotais);

  const estagios: KStageStats[] = imaturas.map((stage) => {
    const valores = talhoes.map((t) => t.k[stage.codigo] ?? 0);
    const media = mean(valores);
    const dp = sampleSd(valores);
    return {
      codigo: stage.codigo,
      label: stage.label,
      valores,
      soma: somar(valores),
      media,
      dp,
      ep: standardError(dp, n),
      pctK: div(media, mediaK) * 100,
    };
  });

  const ordenados = [...talhoes].sort((a, b) => a.kTotal - b.kTotal);
  const menor = ordenados[0];
  const maior = ordenados[ordenados.length - 1];
  return {
    n,
    talhoes,
    estagios,
    kTotal: { valores: kTotais, soma: somar(kTotais), media: mediaK, dp: dpK, ep: standardError(dpK, n), pctK: n > 0 ? 100 : 0 },
    talhaoMenorK: menor ? { numero: menor.numero, kTotal: menor.kTotal } : null,
    talhaoMaiorK: maior ? { numero: maior.numero, kTotal: maior.kTotal } : null,
  };
}

// ---------------------------------------------------------------------------------------
// Correlação de Pearson com teste t de Student (RF013)
// ---------------------------------------------------------------------------------------

export function computeCorrelationMatrix(resumo: KSummaryStats): CorrelationMatrix {
  const variaveis = [
    ...resumo.estagios.map((e) => ({ codigo: e.codigo, label: e.label, valores: e.valores })),
    { codigo: 'K', label: 'K total', valores: resumo.kTotal.valores },
  ];
  const matriz = variaveis.map((vi) =>
    variaveis.map((vj) => correlationTest(vi === vj ? 1 : pearson(vi.valores, vj.valores), vi.valores.length)),
  );
  const ultima = matriz.length - 1;
  const comK = resumo.estagios.map((e, i) => {
    const cel = matriz[ultima][i];
    return { codigo: e.codigo, label: e.label, r: cel.r, r2: cel.r * cel.r, t: cel.t, gl: cel.gl, p: cel.p, significancia: cel.significancia };
  });
  return { n: resumo.n, variaveis: variaveis.map(({ codigo, label }) => ({ codigo, label })), matriz, comK };
}

export function correlationTest(r: number, n: number): CorrelationCell {
  const gl = Math.max(n - 2, 0);
  if (gl === 0) return { r, t: 0, gl, p: 1, significancia: 'ns' };
  if (Math.abs(r) >= 1) return { r, t: null, gl, p: 0, significancia: '**' };
  const t = r * Math.sqrt(gl / (1 - r * r));
  const p = studentTTwoTailedP(t, gl);
  return { r, t, gl, p, significancia: significancia(p) };
}

export function significancia(p: number): Significancia {
  return p < 0.01 ? '**' : p < 0.05 ? '*' : 'ns';
}

// ---------------------------------------------------------------------------------------
// Regressão linear simples com ANOVA completa e IC 95% (RF014)
// ---------------------------------------------------------------------------------------

export function linearRegressionAnova(x: number[], y: number[], xLabel = 'X', yLabel = 'Y'): AnovaRegressionResult {
  const n = Math.min(x.length, y.length);
  const xs = x.slice(0, n);
  const ys = y.slice(0, n);
  const mx = mean(xs);
  const my = mean(ys);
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
  const glRes = Math.max(n - 2, 0);
  const qmReg = sqReg;
  const qmRes = glRes > 0 ? sqRes / glRes : 0;
  const f = qmRes > 0 ? qmReg / qmRes : 0;
  const pF = qmRes > 0 && glRes > 0 ? fUpperTailP(f, 1, glRes) : 1;
  const r2 = sqTot > 0 ? sqReg / sqTot : 0;
  const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  const se = Math.sqrt(qmRes);
  const seB = sxx > 0 ? se / Math.sqrt(sxx) : 0;
  const seA = n > 0 && sxx > 0 ? se * Math.sqrt(1 / n + (mx * mx) / sxx) : 0;
  const tB = seB > 0 ? b / seB : 0;
  const tA = seA > 0 ? a / seA : 0;
  const tCrit = glRes > 0 ? studentTQuantile(0.975, glRes) : 0;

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
      regressao: { gl: 1, sq: sqReg, qm: qmReg, f, p: pF },
      residuo: { gl: glRes, sq: sqRes, qm: qmRes },
      total: { gl: Math.max(n - 1, 0), sq: sqTot },
    },
    coeficientes: {
      intersecao: {
        valor: a,
        erroPadrao: seA,
        t: tA,
        p: glRes > 0 && seA > 0 ? studentTTwoTailedP(tA, glRes) : 1,
        ic95: [a - tCrit * seA, a + tCrit * seA],
      },
      inclinacao: {
        valor: b,
        erroPadrao: seB,
        t: tB,
        p: glRes > 0 && seB > 0 ? studentTTwoTailedP(tB, glRes) : 1,
        ic95: [b - tCrit * seB, b + tCrit * seB],
      },
    },
  };
}

/** Regressão de cada kx (Y) em função de Ktotal (X), como na planilha (Excel "Regressão"). */
export function computeStageRegressions(resumo: KSummaryStats): AnovaRegressionResult[] {
  return resumo.estagios.map((e) => ({
    codigo: e.codigo,
    label: e.label,
    ...linearRegressionAnova(resumo.kTotal.valores, e.valores, 'K total', `k ${e.codigo}`),
  }));
}

// ---------------------------------------------------------------------------------------
// Estágio crítico (Podoler & Rogers, 1975) e flutuação de Varley & Gradwell (RF015/RF016)
// ---------------------------------------------------------------------------------------

/**
 * Estágio crítico = maior inclinação b positiva entre os estágios cuja correlação com Ktotal é
 * significativa (p < 0,05). Sem nenhum estágio significativo, vale o maior b. Σb = 1.
 */
export function computeCriticalStageAnalysis(tables: PlotLifeTable[], stages: StageInput[]): CriticalStageComparison {
  return criticalStageFromRegressions(computeStageRegressions(computeKSummaryStats(tables, stages)));
}

export function criticalStageFromRegressions(regressoes: AnovaRegressionResult[]): CriticalStageComparison {
  const n = regressoes[0]?.n ?? 0;
  const estagios: CriticalStageComparison['estagios'] = regressoes.map((reg) => {
    const teste = correlationTest(reg.r, reg.n);
    return {
      codigo: reg.codigo ?? '',
      label: reg.label ?? '',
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

  type Estagio = CriticalStageComparison['estagios'][number];
  const escolher = (lista: Estagio[]) =>
    lista.reduce<Estagio | null>((melhor, e) => (e.b > 0 && (melhor === null || e.b > melhor.b) ? e : melhor), null);

  let critico: CriticalStageComparison['critico'] = null;
  if (n >= 2) {
    const e = escolher(estagios.filter((x) => x.significativo)) ?? escolher(estagios);
    if (e) {
      critico = { codigo: e.codigo, label: e.label, b: e.b, a: e.a, r: e.r, r2: e.r2, p: e.p, f: e.f, ic95b: e.ic95b, significativo: e.significativo };
    }
  }
  return { n, somaB: estagios.reduce((acc, e) => acc + e.b, 0), estagios, critico };
}

export function computeFluctuationSeries(resumo: KSummaryStats): FluctuationSeries {
  return {
    talhoes: resumo.talhoes.map((t) => t.numero),
    kTotal: resumo.kTotal.valores,
    series: resumo.estagios.map((e) => ({ codigo: e.codigo, label: e.label, valores: e.valores, r: pearson(resumo.kTotal.valores, e.valores) })),
  };
}

// ---------------------------------------------------------------------------------------
// Estatística
// ---------------------------------------------------------------------------------------

export function mean(values: number[]): number {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

export function sampleSd(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((acc, v) => acc + (v - m) ** 2, 0) / (values.length - 1));
}

export function standardError(sd: number, n: number): number {
  return n > 0 ? sd / Math.sqrt(n) : 0;
}

export function pearson(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  const mx = mean(x.slice(0, n));
  const my = mean(y.slice(0, n));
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

export function slopeIntercept(x: number[], y: number[]): { a: number; b: number } {
  const n = Math.min(x.length, y.length);
  const mx = mean(x.slice(0, n));
  const my = mean(y.slice(0, n));
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: my - b * mx, b };
}

/** p-valor bilateral do teste t para r (gl = n - 2). */
export function correlationPValue(r: number, n: number): number {
  return correlationTest(r, n).p;
}

export function studentTTwoTailedP(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  return regularizedIncompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** Cauda superior da F de Snedecor (valor-p da ANOVA). */
export function fUpperTailP(f: number, d1: number, d2: number): number {
  if (f <= 0) return 1;
  if (!Number.isFinite(f)) return 0;
  return regularizedIncompleteBeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);
}

/** Quantil unilateral da t de Student por bisseção (IC 95%: prob = 0,975). */
export function studentTQuantile(prob: number, df: number): number {
  const alvo = 2 * (1 - prob);
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (studentTTwoTailedP(mid, df) > alvo) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnBeta = logGamma(a + b) - logGamma(a) - logGamma(b);
  const front = Math.exp(lnBeta + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (front * betaCf(x, a, b)) / a;
  return 1 - (front * betaCf(1 - x, b, a)) / b;
}

function logGamma(z: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const zz = z - 1;
  let x = c[0];
  for (let i = 1; i < 9; i++) x += c[i] / (zz + i);
  const t = zz + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaCf(x: number, a: number, b: number): number {
  const fpmin = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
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
    if (Math.abs(del - 1) < 3e-16) break;
  }
  return h;
}

// ---------------------------------------------------------------------------------------
// Segurança numérica (RN016)
// ---------------------------------------------------------------------------------------

function somar(values: number[] | undefined): number {
  if (!values) return 0;
  let total = 0;
  for (const v of values) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) total += n;
  }
  return total;
}

function div(numerador: number, denominador: number): number {
  return denominador > 0 && Number.isFinite(numerador) ? numerador / denominador : 0;
}

function logRatio(atual: number, proximo: number): number {
  return atual > 0 && proximo > 0 ? Math.log10(atual) - Math.log10(proximo) : 0;
}
