import { Injectable } from '@nestjs/common';
import crypto from 'crypto';
import { CenarioRepository, TalhaoComAmostras } from '../repositories/CenarioRepository';
import { CatalogoService } from './CatalogoService';
import { CompleteAnalysis, LifeTableMathEngine, LifeTableOptions, PlotInput, StageInput } from './LifeTableMathEngine';
import {
  AmostraEstruturaDTO,
  ApiException,
  AreaExperimentalModel,
  AtualizarCelulaContagemDTO,
  AtualizarCenarioMetadadosDTO,
  AtualizarContagensTalhaoDTO,
  AtualizarCoordenadaAmostraDTO,
  CenarioAnaliticoModel,
  ContagensPorFase,
  CriarCenarioDTO,
  FasePersistencia,
  MoverRegiaoTalhaoDTO,
  PragaModel,
  ResumoAnaliticoModel,
  TalhaoPersistencia,
} from '../models/DomainModels';

type Coordenada = { latitude: number; longitude: number };

/**
 * Regras de negócio dos cenários analíticos: criação parametrizada, geração de amostras
 * georreferenciadas nas áreas da UniRV, sincronização da coleta, deslocamento espacial de
 * talhões e integridade (ex.: não excluir o último cenário).
 */
@Injectable()
export class CenarioService {
  // Geometria da grade amostral (graus decimais, WGS84)
  private static readonly AMOSTRAS_POR_LINHA = 5;
  private static readonly PASSO_LAT = 0.00028; // ~31 m entre linhas de amostras
  private static readonly PASSO_LNG = 0.00032; // ~34 m entre colunas de amostras
  private static readonly DESLOCAMENTO_ALTERNADO = 0.00005;
  private static readonly TALHOES_POR_LINHA = 4;

  constructor(
    private readonly cenarioRepo: CenarioRepository,
    private readonly catalogoService: CatalogoService,
    private readonly mathEngine: LifeTableMathEngine,
  ) {}

  // -------------------------------------------------------------------------------------
  // Consultas
  // -------------------------------------------------------------------------------------

  async listarCenarios(): Promise<CenarioAnaliticoModel[]> {
    const cenarios = await this.cenarioRepo.listarTodosCenariosCompletos();
    return cenarios.map((cenario) => ({ ...cenario, resumoAnalitico: this.calcularResumo(cenario) }));
  }

  async buscarCenario(id: string): Promise<CenarioAnaliticoModel & { analise: CompleteAnalysis }> {
    const cenario = await this.obterCenarioOuFalhar(id);
    return { ...cenario, resumoAnalitico: this.calcularResumo(cenario), analise: this.calcularAnalise(cenario) };
  }

  calcularAnalise(cenario: CenarioAnaliticoModel, options: LifeTableOptions = {}): CompleteAnalysis {
    return this.mathEngine.computeCompleteAnalysis(this.paraPlots(cenario), this.paraStages(cenario), options);
  }

  calcularResumo(cenario: CenarioAnaliticoModel): ResumoAnaliticoModel {
    const stages = this.paraStages(cenario);
    const tabelas = this.mathEngine.computeAllPlotTables(this.paraPlots(cenario), stages);
    const media = this.mathEngine.computeMeanLifeTable(tabelas, stages);
    const critico = this.mathEngine.computeCriticalStageAnalysis(tabelas, stages).critico;
    return {
      talhoesValidos: media.n,
      estagioCritico: critico ? { codigo: critico.codigo, label: critico.label, b: critico.b, r: critico.r } : null,
      mortalidadeTotalMedia: media.mortalidadeTotalMedia,
      mortalidadeTotalEp: media.mortalidadeTotalEp,
      kTotalMedio: media.kTotalMedio,
      kTotalMedioTalhoes: media.kTotalMedioTalhoes,
    };
  }

  // -------------------------------------------------------------------------------------
  // Criação (assistente de 3 etapas)
  // -------------------------------------------------------------------------------------

  async criarNovoCenario(dto: CriarCenarioDTO): Promise<CenarioAnaliticoModel> {
    const cultura = await this.catalogoService.buscarCultura(dto.culturaId);
    const praga = cultura.pragas.find((p) => p.id === dto.pragaId);
    if (!praga) {
      throw ApiException.badRequest(`A praga "${dto.pragaId}" não pertence à cultura ${cultura.nome}.`);
    }

    const areas = await this.catalogoService.listarAreasUnirv();
    if (areas.length === 0) {
      throw ApiException.conflict('Nenhuma área experimental cadastrada no banco.');
    }
    const area = dto.areaExperimentalId ? areas.find((a) => a.id === dto.areaExperimentalId) : areas[0];
    if (!area) {
      throw ApiException.badRequest(`Área experimental "${dto.areaExperimentalId}" não existe.`);
    }

    const fases = this.montarFases(this.catalogoService.sugerirFases(praga));
    const id = this.gerarId();
    const agora = this.agora();
    const contagensDemo = dto.gerarDadosDemo
      ? this.gerarContagensDemo(fases, dto.numTalhoes, dto.numAmostrasPorTalhao, praga, `${id}:${praga.id}`)
      : null;

    const talhoes: TalhaoPersistencia[] = Array.from({ length: dto.numTalhoes }, (_, i) => {
      const numero = i + 1;
      const centro = this.centroDoSlot(area, numero, dto.numAmostrasPorTalhao);
      return {
        numero,
        nome: `Talhão ${numero}`,
        areaExperimentalId: area.id,
        amostras: this.gerarAmostras(centro, dto.numAmostrasPorTalhao, area, numero, agora),
        contagens: contagensDemo ? contagensDemo[i] : this.contagensZeradas(fases, dto.numAmostrasPorTalhao),
      };
    });

    const usuarioId = await this.catalogoService.resolverUsuarioId(dto.usuarioNome);
    await this.cenarioRepo.criarCenario(
      {
        id,
        nome: dto.nome,
        usuarioId,
        usuarioNome: dto.usuarioNome,
        culturaId: cultura.id,
        pragaId: praga.id,
        areaExperimentalId: area.id,
        numTalhoes: dto.numTalhoes,
        numAmostrasPorTalhao: dto.numAmostrasPorTalhao,
        observacoes: dto.observacoes ?? null,
        fases,
        talhoes,
      },
      agora,
    );
    return this.obterComResumo(id);
  }

  // -------------------------------------------------------------------------------------
  // Metadados, ativação, duplicação e exclusão
  // -------------------------------------------------------------------------------------

  async atualizarMetadados(id: string, dto: AtualizarCenarioMetadadosDTO): Promise<CenarioAnaliticoModel> {
    await this.obterCenarioOuFalhar(id);
    const usuarioId = dto.usuarioNome !== undefined ? await this.catalogoService.resolverUsuarioId(dto.usuarioNome) : undefined;
    await this.cenarioRepo.atualizarMetadados(
      id,
      {
        nome: dto.nome,
        usuarioNome: dto.usuarioNome,
        usuarioId,
        criadoEm: dto.criadoEm !== undefined ? this.normalizarDataHora(dto.criadoEm) : undefined,
        observacoes: dto.observacoes,
      },
      this.agora(),
    );
    return this.obterComResumo(id);
  }

  async ativarCenario(id: string): Promise<CenarioAnaliticoModel> {
    const ativado = await this.cenarioRepo.ativarCenario(id);
    if (!ativado) {
      throw ApiException.notFound(`Cenário "${id}" não encontrado.`);
    }
    return this.obterComResumo(id);
  }

  async duplicarCenario(id: string): Promise<CenarioAnaliticoModel> {
    const origem = await this.obterCenarioOuFalhar(id);
    const novoId = this.gerarId();
    const novoNome = `${origem.nome} (Cópia)`.slice(0, 220);
    await this.cenarioRepo.duplicarCenario(id, novoId, novoNome, this.agora());
    return this.obterComResumo(novoId);
  }

  async excluirCenario(id: string): Promise<{ mensagem: string; cenarioAtivoId: string | null }> {
    const total = await this.cenarioRepo.contarCenarios();
    if (!(await this.cenarioRepo.existeCenario(id))) {
      throw ApiException.notFound(`Cenário "${id}" não encontrado.`);
    }
    if (total <= 1) {
      throw ApiException.conflict('Não é possível excluir o último cenário cadastrado. Mantenha ao menos um cenário ativo.');
    }
    const { eraAtivo } = await this.cenarioRepo.excluirCenario(id);
    let cenarioAtivoId: string | null = null;
    if (eraAtivo) {
      cenarioAtivoId = await this.cenarioRepo.buscarCenarioMaisRecenteId();
      if (cenarioAtivoId) {
        await this.cenarioRepo.ativarCenario(cenarioAtivoId);
      }
    }
    return { mensagem: 'Cenário excluído com talhões, amostras e contagens.', cenarioAtivoId };
  }

  // -------------------------------------------------------------------------------------
  // Coleta: sincronização estrutural e edição de células
  // -------------------------------------------------------------------------------------

  async sincronizarColeta(id: string, dto: AtualizarContagensTalhaoDTO): Promise<CenarioAnaliticoModel> {
    const atual = await this.obterCenarioOuFalhar(id);
    const areas = await this.catalogoService.listarAreasUnirv();
    const areaPadrao = areas.find((a) => a.id === atual.areaExperimentalId) ?? areas[0];

    const fases = this.montarFases(dto.fases);
    const numAmostras = dto.numAmostrasPorTalhao;
    const agora = this.agora();
    const talhoesAtuais = new Map(atual.talhoes.map((t) => [t.numero, t]));

    const talhoes: TalhaoPersistencia[] = dto.talhoes.map((entrada, i) => {
      const numero = i + 1;
      const anterior = entrada.numero !== undefined ? talhoesAtuais.get(entrada.numero) : undefined;
      const nomeInformado = (entrada.nome ?? '').trim();
      const nome = !nomeInformado || /^talh[aã]o\s*\d+$/i.test(nomeInformado) ? `Talhão ${numero}` : nomeInformado.slice(0, 100);

      const amostrasInformadas = entrada.amostras ?? anterior?.amostras ?? [];
      let areaId = entrada.areaExperimentalId !== undefined ? entrada.areaExperimentalId : anterior?.areaExperimentalId ?? null;
      if (areaId && !areas.some((a) => a.id === areaId)) {
        throw ApiException.badRequest(`Talhão ${numero}: área experimental "${areaId}" não existe.`);
      }
      const area = areas.find((a) => a.id === areaId) ?? areaPadrao;
      const amostras = this.completarAmostras(amostrasInformadas, numAmostras, area, numero, agora);
      if (!areaId) {
        areaId = this.areaMaisProxima(this.centroide(amostras), areas)?.id ?? area.id;
      }

      return {
        numero,
        nome,
        areaExperimentalId: areaId,
        amostras,
        contagens: this.normalizarContagens(entrada.contagens ?? {}, fases, numAmostras, numero),
      };
    });

    await this.cenarioRepo.substituirTalhoesEFases(id, fases, talhoes, numAmostras, agora);
    return this.obterComResumo(id);
  }

  async atualizarCelulaContagem(id: string, numeroTalhao: number, dto: AtualizarCelulaContagemDTO) {
    const cenario = await this.obterCenarioOuFalhar(id);
    if (!cenario.talhoes.some((t) => t.numero === numeroTalhao)) {
      throw ApiException.notFound(`Talhão ${numeroTalhao} não existe no cenário.`);
    }
    if (!cenario.fases.some((f) => f.codigo === dto.codigoFase)) {
      throw ApiException.badRequest(`A fase "${dto.codigoFase}" não pertence ao cenário.`);
    }
    if (dto.indiceAmostra >= cenario.numAmostrasPorTalhao) {
      throw ApiException.badRequest(
        `Índice de amostra ${dto.indiceAmostra} fora do intervalo (0 a ${cenario.numAmostrasPorTalhao - 1}).`,
      );
    }
    const agora = this.agora();
    await this.cenarioRepo.atualizarValorAmostra(id, numeroTalhao, dto.codigoFase, dto.indiceAmostra, dto.quantidade, agora);
    return {
      cenarioId: id,
      numeroTalhao,
      codigoFase: dto.codigoFase,
      indiceAmostra: dto.indiceAmostra,
      quantidade: dto.quantidade,
      atualizadoEm: agora.replace(' ', 'T'),
    };
  }

  // -------------------------------------------------------------------------------------
  // Georreferenciamento: realocação de talhão e ajuste fino de coordenadas
  // -------------------------------------------------------------------------------------

  /**
   * Translada todas as amostras do talhão preservando a dispersão relativa: o centroide
   * vai para a coordenada clicada (Δlat, Δlng) e a área experimental mais próxima é associada.
   */
  async moverRegiaoDoTalhao(id: string, numeroTalhao: number, dto: MoverRegiaoTalhaoDTO): Promise<CenarioAnaliticoModel> {
    const cenario = await this.obterCenarioOuFalhar(id);
    const talhao = await this.obterTalhaoOuFalhar(id, numeroTalhao);
    const areas = await this.catalogoService.listarAreasUnirv();

    let destino: Coordenada;
    let areaForcada: AreaExperimentalModel | undefined;
    if (dto.areaExperimentalId) {
      areaForcada = areas.find((a) => a.id === dto.areaExperimentalId);
      if (!areaForcada) {
        throw ApiException.badRequest(`Área experimental "${dto.areaExperimentalId}" não existe.`);
      }
      destino = this.centroDoSlot(areaForcada, numeroTalhao, cenario.numAmostrasPorTalhao);
    } else {
      destino = { latitude: dto.latitude as number, longitude: dto.longitude as number };
    }

    const agora = this.agora();
    let novasAmostras: Array<{ indice: number; latitude: number; longitude: number }>;
    if (talhao.amostras.length === 0) {
      const areaRef = areaForcada ?? this.areaMaisProxima(destino, areas) ?? areas[0];
      novasAmostras = this.gerarAmostras(destino, cenario.numAmostrasPorTalhao, areaRef, numeroTalhao, agora);
    } else {
      const centro = this.centroide(talhao.amostras);
      const dLat = destino.latitude - centro.latitude;
      const dLng = destino.longitude - centro.longitude;
      novasAmostras = talhao.amostras.map((a) => ({
        indice: a.indice,
        latitude: this.arredondar(a.latitude + dLat),
        longitude: this.arredondar(a.longitude + dLng),
      }));
    }

    const area = areaForcada ?? this.areaMaisProxima(this.centroide(novasAmostras), areas);
    const observacoes = new Map(talhao.amostras.map((a) => [a.indice, a.observacao]));
    const comObservacao = novasAmostras.map((a) => ({
      ...a,
      observacao: area ? this.observacaoAtualizada(observacoes.get(a.indice), area, numeroTalhao, a.indice) : observacoes.get(a.indice) ?? null,
    }));
    await this.cenarioRepo.atualizarCoordenadasTalhao(id, talhao.id, comObservacao, area?.id ?? null, agora);
    return this.obterComResumo(id);
  }

  async atualizarCoordenadaAmostra(
    id: string,
    numeroTalhao: number,
    indiceAmostra: number,
    dto: AtualizarCoordenadaAmostraDTO,
  ): Promise<CenarioAnaliticoModel> {
    await this.obterCenarioOuFalhar(id);
    const talhao = await this.obterTalhaoOuFalhar(id, numeroTalhao);
    const amostra = talhao.amostras.find((a) => a.indice === indiceAmostra);
    if (!amostra) {
      throw ApiException.notFound(`Amostra A${indiceAmostra + 1} não existe no Talhão ${numeroTalhao}.`);
    }
    const coordenadas = talhao.amostras.map((a) =>
      a.indice === indiceAmostra
        ? { indice: a.indice, latitude: this.arredondar(dto.latitude), longitude: this.arredondar(dto.longitude), observacao: a.observacao }
        : { indice: a.indice, latitude: a.latitude, longitude: a.longitude, observacao: a.observacao },
    );
    const areas = await this.catalogoService.listarAreasUnirv();
    const area = this.areaMaisProxima(this.centroide(coordenadas), areas);
    const atualizar = coordenadas.map((c) => ({
      ...c,
      observacao: area ? this.observacaoAtualizada(c.observacao, area, numeroTalhao, c.indice) : c.observacao,
    }));
    await this.cenarioRepo.atualizarCoordenadasTalhao(id, talhao.id, atualizar, area?.id ?? talhao.areaExperimentalId, this.agora());
    return this.obterComResumo(id);
  }

  // -------------------------------------------------------------------------------------
  // Conversões para o motor matemático
  // -------------------------------------------------------------------------------------

  paraStages(cenario: Pick<CenarioAnaliticoModel, 'fases'>): StageInput[] {
    return [...cenario.fases]
      .sort((a, b) => a.ordem - b.ordem)
      .map((f) => ({ codigo: f.codigo, label: f.label }));
  }

  paraPlots(cenario: Pick<CenarioAnaliticoModel, 'talhoes'>): PlotInput[] {
    return cenario.talhoes.map((t) => ({ numero: t.numero, nome: t.nome, contagens: t.contagens }));
  }

  // -------------------------------------------------------------------------------------
  // Auxiliares de domínio
  // -------------------------------------------------------------------------------------

  private async obterCenarioOuFalhar(id: string): Promise<CenarioAnaliticoModel> {
    const cenario = await this.cenarioRepo.buscarCenarioPorId(id);
    if (!cenario) {
      throw ApiException.notFound(`Cenário "${id}" não encontrado.`);
    }
    return cenario;
  }

  private async obterTalhaoOuFalhar(id: string, numero: number): Promise<TalhaoComAmostras> {
    const talhao = await this.cenarioRepo.buscarTalhao(id, numero);
    if (!talhao) {
      throw ApiException.notFound(`Talhão ${numero} não existe no cenário "${id}".`);
    }
    return talhao;
  }

  private async obterComResumo(id: string): Promise<CenarioAnaliticoModel> {
    const cenario = await this.obterCenarioOuFalhar(id);
    return { ...cenario, resumoAnalitico: this.calcularResumo(cenario) };
  }

  /** Normaliza a lista de fases: ordem sequencial, primeira = inicial, última = terminal. */
  private montarFases(fases: Array<{ codigo: string; label: string }>): FasePersistencia[] {
    const vistos = new Set<string>();
    for (const fase of fases) {
      const chave = fase.codigo.toLowerCase();
      if (vistos.has(chave)) {
        throw ApiException.badRequest(`Código de fase duplicado: "${fase.codigo}".`);
      }
      vistos.add(chave);
    }
    return fases.map((fase, i) => ({
      codigo: fase.codigo,
      label: fase.label,
      ordem: i + 1,
      isInitial: i === 0,
      isTerminal: i === fases.length - 1,
      isNymph: i > 0 && i < fases.length - 1,
    }));
  }

  private normalizarContagens(
    entrada: ContagensPorFase,
    fases: FasePersistencia[],
    numAmostras: number,
    numeroTalhao: number,
  ): ContagensPorFase {
    const saida: ContagensPorFase = {};
    for (const fase of fases) {
      const valores = entrada[fase.codigo] ?? [];
      if (!Array.isArray(valores)) {
        throw ApiException.badRequest(`Talhão ${numeroTalhao}, fase ${fase.codigo}: contagens devem ser um vetor.`);
      }
      saida[fase.codigo] = Array.from({ length: numAmostras }, (_, i) => {
        const bruto = valores[i];
        if (bruto === undefined || bruto === null || (bruto as unknown) === '') return 0;
        const valor = Number(bruto);
        if (!Number.isFinite(valor) || valor < 0 || !Number.isInteger(valor)) {
          throw ApiException.badRequest(
            `Talhão ${numeroTalhao}, fase ${fase.codigo}, amostra A${i + 1}: contagem deve ser inteira e não negativa.`,
            { valor: bruto },
          );
        }
        return valor;
      });
    }
    return saida;
  }

  private contagensZeradas(fases: FasePersistencia[], numAmostras: number): ContagensPorFase {
    return Object.fromEntries(fases.map((f) => [f.codigo, new Array<number>(numAmostras).fill(0)]));
  }

  /** Centro do talhão dentro da área: grade de 4 talhões por linha ao redor da coordenada da estação. */
  private centroDoSlot(area: AreaExperimentalModel, numero: number, numAmostras: number): Coordenada {
    const linhasAmostra = Math.ceil(numAmostras / CenarioService.AMOSTRAS_POR_LINHA);
    const passoLat = Math.max(0.0022, linhasAmostra * CenarioService.PASSO_LAT + 0.001);
    const passoLng = CenarioService.AMOSTRAS_POR_LINHA * CenarioService.PASSO_LNG + 0.0012;
    const slot = (numero - 1) % 12;
    const linha = Math.floor(slot / CenarioService.TALHOES_POR_LINHA);
    const coluna = slot % CenarioService.TALHOES_POR_LINHA;
    return {
      latitude: this.arredondar(area.latitude + passoLat - linha * passoLat),
      longitude: this.arredondar(area.longitude + (coluna - 1.5) * passoLng),
    };
  }

  /** Grade de 5 amostras por linha centrada na coordenada informada. */
  private gerarAmostras(centro: Coordenada, numAmostras: number, area: AreaExperimentalModel, numeroTalhao: number, agora: string) {
    const linhas = Math.ceil(numAmostras / CenarioService.AMOSTRAS_POR_LINHA);
    const origem = {
      latitude: centro.latitude + ((linhas - 1) / 2) * CenarioService.PASSO_LAT,
      longitude: centro.longitude - 2 * CenarioService.PASSO_LNG,
    };
    return Array.from({ length: numAmostras }, (_, indice) => this.pontoDaGrade(origem, indice, area, numeroTalhao, agora));
  }

  /** Mantém as amostras existentes e acrescenta as que faltam continuando a grade a partir da A1. */
  private completarAmostras(
    existentes: AmostraEstruturaDTO[],
    numAmostras: number,
    area: AreaExperimentalModel,
    numeroTalhao: number,
    agora: string,
  ): TalhaoPersistencia['amostras'] {
    const porIndice = new Map(existentes.filter((a) => a.indice >= 0 && a.indice < numAmostras).map((a) => [a.indice, a]));
    let origem: Coordenada;
    const primeira = porIndice.get(0) ?? existentes[0];
    if (primeira) {
      const linha = Math.floor(primeira.indice / CenarioService.AMOSTRAS_POR_LINHA);
      const coluna = primeira.indice % CenarioService.AMOSTRAS_POR_LINHA;
      origem = {
        latitude: primeira.latitude + linha * CenarioService.PASSO_LAT - (primeira.indice % 2) * CenarioService.DESLOCAMENTO_ALTERNADO,
        longitude: primeira.longitude - coluna * CenarioService.PASSO_LNG,
      };
    } else {
      const centro = this.centroDoSlot(area, numeroTalhao, numAmostras);
      const linhas = Math.ceil(numAmostras / CenarioService.AMOSTRAS_POR_LINHA);
      origem = {
        latitude: centro.latitude + ((linhas - 1) / 2) * CenarioService.PASSO_LAT,
        longitude: centro.longitude - 2 * CenarioService.PASSO_LNG,
      };
    }

    return Array.from({ length: numAmostras }, (_, indice) => {
      const existente = porIndice.get(indice);
      if (existente) {
        return {
          indice,
          latitude: this.arredondar(existente.latitude),
          longitude: this.arredondar(existente.longitude),
          dataHoraColeta: (existente.dataHoraColeta ?? '').toString().trim() || agora.slice(0, 16),
          observacao: this.observacaoAtualizada(existente.observacao, area, numeroTalhao, indice),
        };
      }
      return this.pontoDaGrade(origem, indice, area, numeroTalhao, agora);
    });
  }

  private pontoDaGrade(origem: Coordenada, indice: number, area: AreaExperimentalModel, numeroTalhao: number, agora: string) {
    const linha = Math.floor(indice / CenarioService.AMOSTRAS_POR_LINHA);
    const coluna = indice % CenarioService.AMOSTRAS_POR_LINHA;
    return {
      indice,
      latitude: this.arredondar(origem.latitude - linha * CenarioService.PASSO_LAT + (indice % 2) * CenarioService.DESLOCAMENTO_ALTERNADO),
      longitude: this.arredondar(origem.longitude + coluna * CenarioService.PASSO_LNG),
      dataHoraColeta: agora.slice(0, 16),
      observacao: this.observacaoPadrao(area, numeroTalhao, indice),
    };
  }

  private observacaoPadrao(area: AreaExperimentalModel, numeroTalhao: number, indice: number): string {
    return `${area.nomeCurto} · Talhão ${numeroTalhao} · Amostra ${indice + 1}`;
  }

  /** Mantém o texto original quando ele já descreve a mesma área, talhão e amostra. */
  private observacaoAtualizada(existente: string | null | undefined, area: AreaExperimentalModel, numeroTalhao: number, indice: number): string | null {
    if (!this.ehObservacaoAutomatica(existente)) {
      return existente ?? null;
    }
    const esperado = this.observacaoPadrao(area, numeroTalhao, indice);
    const normalizar = (texto: string) => texto.replace(/\s*[·—]\s*/g, ' | ').trim().toLowerCase();
    return existente && normalizar(existente) === normalizar(esperado) ? existente : esperado;
  }

  /** Observações geradas automaticamente (seed ou sistema) acompanham a área e o número do talhão. */
  private ehObservacaoAutomatica(texto: string | null | undefined): boolean {
    return !texto || /\s[·—-]\s*Talh[aã]o\s+\d+\s*[·—-]\s*Amostra\s+\d+\s*$/i.test(texto);
  }

  private centroide(pontos: Coordenada[]): Coordenada {
    if (pontos.length === 0) return { latitude: 0, longitude: 0 };
    const soma = pontos.reduce((acc, p) => ({ latitude: acc.latitude + p.latitude, longitude: acc.longitude + p.longitude }), {
      latitude: 0,
      longitude: 0,
    });
    return { latitude: soma.latitude / pontos.length, longitude: soma.longitude / pontos.length };
  }

  /** Distância geodésica (Haversine, km) para escolher a estação experimental mais próxima. */
  private areaMaisProxima(ponto: Coordenada, areas: AreaExperimentalModel[]): AreaExperimentalModel | undefined {
    const rad = (graus: number) => (graus * Math.PI) / 180;
    const distancia = (a: Coordenada, b: Coordenada) => {
      const dLat = rad(b.latitude - a.latitude);
      const dLng = rad(b.longitude - a.longitude);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
      return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
    };
    let melhor: AreaExperimentalModel | undefined;
    let menor = Infinity;
    for (const area of areas) {
      const d = distancia(ponto, area);
      if (d < menor) {
        menor = d;
        melhor = area;
      }
    }
    return melhor;
  }

  /**
   * Gera contagens experimentais plausíveis para a praga (dados de demonstração persistidos no banco):
   * cada amostra recebe uma coorte de ovos e a mortalidade de cada fase segue uma binomial; a fase
   * crítica típica da praga varia entre talhões, o que a torna o fator-chave da regressão.
   */
  private gerarContagensDemo(
    fases: FasePersistencia[],
    numTalhoes: number,
    numAmostras: number,
    praga: PragaModel,
    semente: string,
  ): ContagensPorFase[] {
    const rng = this.criarGeradorAleatorio(semente);
    const chaves = this.fasesChave(fases, praga.faseCriticaTipica);

    return Array.from({ length: numTalhoes }, () => {
      const intensidade = rng();
      const mortalidade = fases.map((fase) => {
        if (fase.isTerminal) return 0;
        if (chaves.has(fase.codigo)) return 0.12 + 0.4 * intensidade + (rng() - 0.5) * 0.06;
        const base = fase.isInitial ? 0.2 : /^(pu|pp)$/i.test(fase.codigo) ? 0.12 : 0.07;
        return Math.max(0.01, base + (rng() - 0.5) * 0.12);
      });

      const contagens = this.contagensZeradas(fases, numAmostras);
      for (let amostra = 0; amostra < numAmostras; amostra++) {
        let vivos = 6 + Math.floor(rng() * 10);
        fases.forEach((fase, i) => {
          if (fase.isTerminal) {
            contagens[fase.codigo][amostra] = vivos;
            return;
          }
          let mortos = 0;
          for (let k = 0; k < vivos; k++) {
            if (rng() < mortalidade[i]) mortos++;
          }
          contagens[fase.codigo][amostra] = mortos;
          vivos -= mortos;
        });
      }
      return contagens;
    });
  }

  private fasesChave(fases: FasePersistencia[], faseCritica: string | null): Set<string> {
    const intermediarias = fases.filter((f) => !f.isInitial && !f.isTerminal);
    const chaves = new Set<string>();
    for (const token of (faseCritica ?? '').split(/[\/,;]/).map((t) => t.trim().toLowerCase())) {
      if (!token) continue;
      if (token.startsWith('ovo')) chaves.add(fases[0].codigo);
      const exato = fases.find((f) => f.codigo.toLowerCase() === token);
      if (exato && !exato.isTerminal) chaves.add(exato.codigo);
      const instar = /^[nl](\d+)$/.exec(token);
      if (instar && !exato) {
        const equivalente = intermediarias.find((f) => new RegExp(`^[nl]${instar[1]}$`, 'i').test(f.codigo));
        if (equivalente) chaves.add(equivalente.codigo);
      }
      if (token.startsWith('ninfa') || token.startsWith('larva')) {
        const alvo = intermediarias.filter((f) => /^[nl]\d+$/i.test(f.codigo));
        const meio = alvo[Math.floor(alvo.length / 2)];
        if (meio) chaves.add(meio.codigo);
      }
      if (token.startsWith('pupa')) {
        const pupa = fases.find((f) => /^pu$/i.test(f.codigo));
        if (pupa) chaves.add(pupa.codigo);
      }
    }
    if (chaves.size === 0 && intermediarias.length > 0) {
      chaves.add(intermediarias[0].codigo);
    }
    return chaves;
  }

  /** PRNG determinístico (mulberry32) para que a mesma semente gere sempre os mesmos dados. */
  private criarGeradorAleatorio(semente: string): () => number {
    let h = 1779033703 ^ semente.length;
    for (let i = 0; i < semente.length; i++) {
      h = Math.imul(h ^ semente.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  private normalizarDataHora(valor: string): string {
    const texto = valor.trim().replace('T', ' ');
    const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(texto);
    if (!match) {
      throw ApiException.badRequest('Data/hora de criação inválida. Use o formato AAAA-MM-DDTHH:MM.', { valor });
    }
    const [, ano, mes, dia, hora, minuto, segundo] = match;
    const data = new Date(Number(ano), Number(mes) - 1, Number(dia), Number(hora), Number(minuto), Number(segundo ?? 0));
    if (data.getMonth() !== Number(mes) - 1 || data.getDate() !== Number(dia)) {
      throw ApiException.badRequest('Data de criação inexistente no calendário.', { valor });
    }
    return `${ano}-${mes}-${dia} ${hora}:${minuto}:${segundo ?? '00'}`;
  }

  private agora(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  private gerarId(): string {
    return `cen-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  }

  private arredondar(valor: number): number {
    return Math.round(valor * 1e6) / 1e6;
  }
}
