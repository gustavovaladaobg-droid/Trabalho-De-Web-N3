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

export interface CriticalStageComparison {
  n: number;
  somaB: number;
  estagios: Array<{ codigo: string; label: string; b: number; a: number; r: number; r2: number; p: number; significativo: boolean }>;
  critico: { codigo: string; label: string; b: number; r: number; p: number; significativo: boolean } | null;
}

/** Parte da resposta de POST /api/analise/calcular usada para conferência. */
export interface AnaliseBackendResumo {
  calculadoEm: string;
  tempoMs: number;
  usarPlanilha100rx: boolean;
  tabelasPorTalhao: PlotLifeTable[];
  tabelaMedia: MeanLifeTable;
  estagioCritico: CriticalStageComparison;
}

export type AbaId = 0 | 1 | 2 | 3;
