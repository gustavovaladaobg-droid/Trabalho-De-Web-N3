/* =========================================================================================
 * Modelos de domínio, contratos dos DTOs e exceção padronizada da API (camada models).
 * Todos os contratos trafegam em camelCase (JSON UTF-8). As classes de DTO com validação
 * (class-validator) ficam em src/dto e implementam estes contratos.
 * ========================================================================================= */

import { HttpException } from '@nestjs/common';

// ---------------------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------------------

export interface UsuarioModel {
  id: number;
  nome: string;
  email: string;
  creaRegistro: string | null;
  instituicao: string;
  cargo: string;
  criadoEm: string;
}

export interface AreaExperimentalModel {
  id: string;
  nome: string;
  nomeCurto: string;
  descricao: string;
  dmsLat: string;
  dmsLng: string;
  latitude: number;
  longitude: number;
}

export interface FaseSugeridaModel {
  codigo: string;
  label: string;
}

export interface PragaModel {
  id: string;
  culturaId: string;
  nomeComum: string;
  nomeCientifico: string;
  ordem: string | null;
  faseCriticaTipica: string | null;
  descricao: string;
  imagem: string;
  fasesSugeridas: FaseSugeridaModel[];
}

export interface CulturaModel {
  id: string;
  nome: string;
  nomeCientifico: string;
  familia: string;
  descricao: string;
  imagem: string;
  qtdPragas: number;
  pragas: PragaModel[];
}

// ---------------------------------------------------------------------------------------
// Cenários analíticos, fases, talhões e amostras
// ---------------------------------------------------------------------------------------

export interface FaseCenarioModel {
  codigo: string;
  label: string;
  ordem: number;
  isInitial: boolean;
  isTerminal: boolean;
  isNymph: boolean;
}

export interface PontoAmostralModel {
  indice: number;
  latitude: number;
  longitude: number;
  dataHoraColeta: string;
  observacao: string | null;
}

/** Contagens do talhão: código da fase -> vetor com 1 valor por amostra (índice 0..A-1). */
export type ContagensPorFase = Record<string, number[]>;

export interface TalhaoModel {
  id: number;
  numero: number;
  nome: string;
  areaExperimentalId: string | null;
  amostras: PontoAmostralModel[];
  contagens: ContagensPorFase;
}

export interface ResumoAnaliticoModel {
  talhoesValidos: number;
  estagioCritico: { codigo: string; label: string; b: number; r: number } | null;
  mortalidadeTotalMedia: number;
  mortalidadeTotalEp: number;
  kTotalMedio: number;
  kTotalMedioTalhoes: number;
}

export interface CenarioAnaliticoModel {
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
  fases: FaseCenarioModel[];
  talhoes: TalhaoModel[];
  resumoAnalitico?: ResumoAnaliticoModel;
}

// ---------------------------------------------------------------------------------------
// DTOs de entrada
// ---------------------------------------------------------------------------------------

export interface CriarCenarioDTO {
  nome: string;
  usuarioNome: string;
  culturaId: string;
  pragaId: string;
  areaExperimentalId?: string | null;
  numTalhoes: number;
  numAmostrasPorTalhao: number;
  observacoes?: string | null;
  /** true = dados experimentais gerados para a praga; false = planilha zerada. */
  gerarDadosDemo: boolean;
}

export interface AtualizarCenarioMetadadosDTO {
  nome?: string;
  usuarioNome?: string;
  criadoEm?: string;
  observacoes?: string | null;
}

export interface FaseEstruturaDTO {
  codigo: string;
  label: string;
}

export interface AmostraEstruturaDTO {
  indice: number;
  latitude: number;
  longitude: number;
  dataHoraColeta?: string | null;
  observacao?: string | null;
}

export interface TalhaoEstruturaDTO {
  numero?: number;
  nome?: string;
  areaExperimentalId?: string | null;
  amostras?: AmostraEstruturaDTO[];
  contagens?: ContagensPorFase;
}

/** Payload do PUT /api/cenarios/:id/coleta (sincronização estrutural completa). */
export interface AtualizarContagensTalhaoDTO {
  numAmostrasPorTalhao: number;
  fases: FaseEstruturaDTO[];
  talhoes: TalhaoEstruturaDTO[];
}

export interface AtualizarCelulaContagemDTO {
  codigoFase: string;
  indiceAmostra: number;
  quantidade: number;
}

export interface MoverRegiaoTalhaoDTO {
  latitude?: number;
  longitude?: number;
  areaExperimentalId?: string;
}

export interface AtualizarCoordenadaAmostraDTO {
  latitude: number;
  longitude: number;
}

// ---------------------------------------------------------------------------------------
// Estruturas internas de persistência (prontas para INSERT)
// ---------------------------------------------------------------------------------------

export interface FasePersistencia {
  codigo: string;
  label: string;
  ordem: number;
  isInitial: boolean;
  isTerminal: boolean;
  isNymph: boolean;
}

export interface TalhaoPersistencia {
  numero: number;
  nome: string;
  areaExperimentalId: string | null;
  amostras: Array<{
    indice: number;
    latitude: number;
    longitude: number;
    dataHoraColeta: string;
    observacao: string | null;
  }>;
  contagens: ContagensPorFase;
}

export interface NovoCenarioPersistencia {
  id: string;
  nome: string;
  usuarioId: number | null;
  usuarioNome: string;
  culturaId: string;
  pragaId: string;
  areaExperimentalId: string | null;
  numTalhoes: number;
  numAmostrasPorTalhao: number;
  observacoes: string | null;
  fases: FasePersistencia[];
  talhoes: TalhaoPersistencia[];
}

// ---------------------------------------------------------------------------------------
// Exceção de domínio padronizada
// ---------------------------------------------------------------------------------------

/** Exceção de domínio: vira { status, erro, detalhes, timestamp } no ErrorHandlerMiddleware. */
export class ApiException extends HttpException {
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super({ erro: message, detalhes: details }, statusCode);
    this.name = 'ApiException';
    this.message = message;
    this.statusCode = statusCode;
    this.details = details;
  }

  static badRequest(message: string, details?: unknown): ApiException {
    return new ApiException(400, message, details);
  }

  static notFound(message: string, details?: unknown): ApiException {
    return new ApiException(404, message, details);
  }

  static conflict(message: string, details?: unknown): ApiException {
    return new ApiException(409, message, details);
  }

  static internal(message: string, details?: unknown): ApiException {
    return new ApiException(500, message, details);
  }
}
