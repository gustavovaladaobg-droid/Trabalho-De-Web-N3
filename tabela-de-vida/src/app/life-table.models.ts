/** Contratos dos cenários analíticos e das tabelas calculadas (espelham o backend). */

export interface StageDef {
  codigo: string;
  label: string;
  ordem: number;
  isInitial: boolean;
  isTerminal: boolean;
  isNymph: boolean;
}

export interface SamplePoint {
  indice: number;
  latitude: number;
  longitude: number;
  dataHoraColeta: string;
  observacao: string | null;
}

export type ContagensPorFase = Record<string, number[]>;

export interface PlotData {
  id: number;
  numero: number;
  nome: string;
  areaExperimentalId: string | null;
  amostras: SamplePoint[];
  contagens: ContagensPorFase;
}

export interface ResumoAnalitico {
  talhoesValidos: number;
  estagioCritico: { codigo: string; label: string; b: number; r: number } | null;
  mortalidadeTotalMedia: number;
  mortalidadeTotalEp: number;
  kTotalMedio: number;
  kTotalMedioTalhoes: number;
}

export interface CenarioAnalitico {
  id: string;
  nome: string;
  usuarioId: number | null;
  usuarioNome: string;
  culturaId: string;
  culturaNome: string;
  culturaNomeCientifico: string;
  culturaImagem: string;
  pragaId: string;
  pragaNomeComum: string;
  pragaNomeCientifico: string;
  pragaOrdem: string | null;
  pragaImagem: string;
  faseCriticaTipica: string | null;
  areaExperimentalId: string | null;
  areaExperimentalNome: string | null;
  numTalhoes: number;
  numAmostrasPorTalhao: number;
  observacoes: string | null;
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
  fases: StageDef[];
  talhoes: PlotData[];
  resumoAnalitico?: ResumoAnalitico;
}

export interface CriarCenarioPayload {
  nome: string;
  usuarioNome: string;
  culturaId: string;
  pragaId: string;
  areaExperimentalId: string | null;
  numTalhoes: number;
  numAmostrasPorTalhao: number;
  observacoes?: string | null;
  gerarDadosDemo: boolean;
}

export interface MetadadosCenarioPayload {
  nome?: string;
  usuarioNome?: string;
  criadoEm?: string;
  observacoes?: string | null;
}

/** Estrutura enviada no PUT /api/cenarios/:id/coleta. */
export interface EstruturaColetaPayload {
  numAmostrasPorTalhao: number;
  fases: Array<{ codigo: string; label: string }>;
  talhoes: Array<{
    numero?: number;
    nome?: string;
    areaExperimentalId?: string | null;
    amostras?: Array<{ indice: number; latitude: number; longitude: number; dataHoraColeta?: string | null; observacao?: string | null }>;
    contagens: ContagensPorFase;
  }>;
}

// ---------------------------------------------------------------------------------------
// Resultados do motor matemático (life-table.math.ts)
// ---------------------------------------------------------------------------------------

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

export type Significancia = '**' | '*' | 'ns';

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

/** RF012: matriz transposta de kx por talhão e linhas de resumo estatístico. */
export interface KSummaryStats {
  n: number;
  talhoes: Array<{ numero: number; nome: string; k: Record<string, number>; kTotal: number; estagioMaiorK: string | null }>;
  estagios: KStageStats[];
  kTotal: { valores: number[]; soma: number; media: number; dp: number; ep: number; pctK: number };
  talhaoMenorK: { numero: number; kTotal: number } | null;
  talhaoMaiorK: { numero: number; kTotal: number } | null;
}

export interface CorrelationCell {
  r: number;
  /** null quando |r| = 1 (t infinito). */
  t: number | null;
  gl: number;
  p: number;
  significancia: Significancia;
}

/** RF013: matriz de Pearson entre os estágios imaturos e Ktotal (última variável). */
export interface CorrelationMatrix {
  n: number;
  variaveis: Array<{ codigo: string; label: string }>;
  matriz: CorrelationCell[][];
  comK: Array<{ codigo: string; label: string; r: number; r2: number; t: number | null; gl: number; p: number; significancia: Significancia }>;
}

/** RF014: regressão linear simples kx = a + b·Ktotal com ANOVA e coeficientes (IC 95%). */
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

export interface CriticalStageComparison {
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

/** RF015: séries de kx e Ktotal ao longo dos talhões (Varley & Gradwell, 1960). */
export interface FluctuationSeries {
  talhoes: number[];
  kTotal: number[];
  series: Array<{ codigo: string; label: string; valores: number[]; r: number }>;
}

/** Parte da resposta de POST /api/analise/calcular usada para conferência. */
export interface AnaliseBackendResumo {
  calculadoEm: string;
  tempoMs: number;
  usarPlanilha100rx: boolean;
  tabelasPorTalhao: PlotLifeTable[];
  tabelaMedia: MeanLifeTable;
  estagioCritico: CriticalStageComparison;
  kSummary: KSummaryStats;
  correlacao: CorrelationMatrix;
  regressoes: AnovaRegressionResult[];
  ranking?: CriticalityRanking;
}

export type AbaId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** RF018: critérios de ordenação do Ranking de Criticidade (Aba 7). */
export type RankingCriterion = 'podoler' | 'mi' | 'potencial' | 'r2';

/** Classe ecológica do estágio segundo Podoler & Rogers (independente do critério escolhido). */
export type ClasseCriticidade = 'chave' | 'secundario' | 'estavel';

/** RF017: um estágio imaturo classificado (1º ao Nº lugar) com todos os indicadores. */
export interface RankedStage {
  posicao: number;
  codigo: string;
  label: string;
  /** Índice relativo de criticidade (0..100%) em relação ao 1º colocado no critério ativo. */
  score: number;
  /** Valor bruto usado na ordenação (b, %MI, aumento %, R²). */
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
  /** 1/Sx: quantas vezes a população do estágio seguinte cresceria sem a mortalidade da fase. */
  potencial: number | null;
  /** Aumento (%) da população adulta se a mortalidade do estágio fosse suprimida. */
  aumentoPop: number;
  classe: ClasseCriticidade;
  justificativa: string;
}

/** RF017/RF018: resultado completo do ranking para o critério selecionado. */
export interface CriticalityRanking {
  criterio: RankingCriterion;
  n: number;
  fatorChave: { codigo: string; label: string; b: number; p: number; significativo: boolean } | null;
  estagios: RankedStage[];
  recomendacao: string;
}
