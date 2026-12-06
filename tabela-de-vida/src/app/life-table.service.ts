import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL, mensagemDeErro } from './api.config';
import {
  AbaId,
  AnaliseBackendResumo,
  RankingCriterion,
  CenarioAnalitico,
  ContagensPorFase,
  CriarCenarioPayload,
  EstruturaColetaPayload,
  MetadadosCenarioPayload,
  PlotData,
  PlotLifeTable,
  StageDef,
} from './life-table.models';
import {
  computeAllPlotTables,
  computeCorrelationMatrix,
  computeCriticalStageAnalysis,
  computeFluctuationSeries,
  computeKSummaryStats,
  computeMeanLifeTable,
  computeStageRegressions,
  criticalStageFromRegressions,
  StageInput,
} from './life-table.math';
import { computeCriticalityRanking } from './ranking.math';
import { NotificacaoService } from './notificacao.service';

export type ModoImportacao = 'replace' | 'append' | 'single';

export interface BlocoImportado {
  numeroTalhao: number | null;
  numAmostras: number;
  contagens: ContagensPorFase;
}

export interface ResumoCenarioLocal {
  talhoesValidos: number;
  estagioCritico: { codigo: string; label: string; b: number; r: number } | null;
  mortalidadeTotalMedia: number;
  kTotalMedioTalhoes: number;
  tabelas: PlotLifeTable[];
}

export interface ConferenciaBackend {
  estado: 'conferindo' | 'confere' | 'diverge' | 'indisponivel';
  tempoMs?: number;
  resultado?: AnaliseBackendResumo;
}

/**
 * Estado central da aplicação: cenários carregados de /api/cenarios, cenário ativo, aba e talhão
 * em edição. Expõe os sinais computados das tabelas (recalculados a cada edição) e sincroniza
 * todas as mutações com o PostgreSQL via API REST.
 */
@Injectable({ providedIn: 'root' })
export class LifeTableService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly notificacao = inject(NotificacaoService);

  // ---------------------------------------------------------------------------------------
  // Estado
  // ---------------------------------------------------------------------------------------

  readonly cenarios = signal<CenarioAnalitico[]>([]);
  readonly cenarioAtivoId = signal<string | null>(null);
  readonly carregando = signal(true);
  readonly falhaConexao = signal<string | null>(null);
  readonly abaAtiva = signal<AbaId>(0);
  readonly selectedPlotIndex = signal(0);
  readonly useSpreadsheet100rx = signal(false);
  readonly operacoesPendentes = signal(0);
  readonly importarAberto = signal(false);

  private readonly analiseBackend = signal<{ assinatura: string; resultado: AnaliseBackendResumo } | null>(null);
  private readonly analiseBackendFalhou = signal(false);
  private readonly celulasPendentes = new Map<string, ReturnType<typeof setTimeout>>();

  // ---------------------------------------------------------------------------------------
  // Sinais computados
  // ---------------------------------------------------------------------------------------

  readonly cenarioAtivo = computed(() => this.cenarios().find((c) => c.id === this.cenarioAtivoId()) ?? null);
  readonly fases = computed<StageDef[]>(() => [...(this.cenarioAtivo()?.fases ?? [])].sort((a, b) => a.ordem - b.ordem));
  readonly stages = computed<StageInput[]>(() => this.fases().map((f) => ({ codigo: f.codigo, label: f.label })));
  readonly talhoes = computed<PlotData[]>(() => [...(this.cenarioAtivo()?.talhoes ?? [])].sort((a, b) => a.numero - b.numero));
  readonly indiceTalhao = computed(() => Math.min(this.selectedPlotIndex(), Math.max(this.talhoes().length - 1, 0)));
  readonly talhaoSelecionado = computed<PlotData | null>(() => this.talhoes()[this.indiceTalhao()] ?? null);
  readonly estagiosImaturos = computed(() => this.fases().filter((f) => !f.isInitial && !f.isTerminal).length);

  readonly plotLifeTables = computed(() =>
    computeAllPlotTables(this.talhoes(), this.stages(), { usarPlanilha100rx: this.useSpreadsheet100rx() }),
  );
  readonly tabelaTalhaoSelecionado = computed<PlotLifeTable | null>(() => this.plotLifeTables()[this.indiceTalhao()] ?? null);
  readonly meanLifeTable = computed(() => computeMeanLifeTable(this.plotLifeTables(), this.stages()));
  /** RF012: matriz de kx e Ktotal por talhão com Σ, média, DP, EP e % de Ktotal. */
  readonly kSummaryStats = computed(() => computeKSummaryStats(this.plotLifeTables(), this.stages()));
  /** RF013: matriz de Pearson (r) com teste t entre os estágios e Ktotal. */
  readonly correlationMatrix = computed(() => computeCorrelationMatrix(this.kSummaryStats()));
  /** RF014: regressão kx = a + b·Ktotal com ANOVA para cada estágio imaturo. */
  readonly anovaResults = computed(() => computeStageRegressions(this.kSummaryStats()));
  /** RF015/RF016: estágio crítico de Podoler & Rogers (maior b com correlação significativa). */
  readonly criticalStageAnalysis = computed(() => criticalStageFromRegressions(this.anovaResults()));
  /** RF015: séries de flutuação espacial de kx e Ktotal (Varley & Gradwell, 1960). */
  readonly fluctuationSeries = computed(() => computeFluctuationSeries(this.kSummaryStats()));
  /** RF018: critério de ordenação ativo na Aba 7. */
  readonly selectedCriterion = signal<RankingCriterion>('podoler');
  /** RF017/RF018: ranking de criticidade dos estágios no critério selecionado. */
  readonly criticalityRanking = computed(() =>
    computeCriticalityRanking(this.meanLifeTable(), this.kSummaryStats(), this.criticalStageAnalysis(), this.selectedCriterion()),
  );

  /** Resumo (estágio crítico, mortalidade e K) de todos os cenários, para a Central de Cenários. */
  readonly resumosLocais = computed(() => {
    const mapa = new Map<string, ResumoCenarioLocal>();
    for (const cenario of this.cenarios()) {
      const stages = [...cenario.fases].sort((a, b) => a.ordem - b.ordem).map((f) => ({ codigo: f.codigo, label: f.label }));
      const tabelas = computeAllPlotTables(cenario.talhoes, stages);
      const media = computeMeanLifeTable(tabelas, stages);
      const critico = computeCriticalStageAnalysis(tabelas, stages).critico;
      mapa.set(cenario.id, {
        talhoesValidos: media.n,
        estagioCritico: critico,
        mortalidadeTotalMedia: media.mortalidadeTotalMedia,
        kTotalMedioTalhoes: media.kTotalMedioTalhoes,
        tabelas,
      });
    }
    return mapa;
  });

  private readonly payloadAnalise = computed(() => {
    const cenario = this.cenarioAtivo();
    if (!cenario) return null;
    const payload = {
      usarPlanilha100rx: this.useSpreadsheet100rx(),
      fases: this.stages(),
      talhoes: this.talhoes().map((t) => ({ numero: t.numero, nome: t.nome, contagens: t.contagens })),
    };
    return { payload, assinatura: this.assinar(JSON.stringify(payload)) };
  });

  /** Conferência do cálculo local (Signals) com o LifeTableMathEngine do backend. */
  readonly conferenciaBackend = computed<ConferenciaBackend>(() => {
    const atual = this.payloadAnalise();
    const backend = this.analiseBackend();
    if (this.analiseBackendFalhou()) return { estado: 'indisponivel' };
    if (!atual || !backend || backend.assinatura !== atual.assinatura) return { estado: 'conferindo' };
    const local = this.plotLifeTables();
    const remoto = backend.resultado.tabelasPorTalhao;
    const proximo = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const confere =
      local.length === remoto.length &&
      local.every((t, i) => proximo(t.kTotal, remoto[i].kTotal) && proximo(t.mortalidadeTotal, remoto[i].mortalidadeTotal)) &&
      proximo(this.meanLifeTable().kTotalMedio, backend.resultado.tabelaMedia.kTotalMedio) &&
      this.criticalStageAnalysis().critico?.codigo === backend.resultado.estagioCritico.critico?.codigo &&
      this.confereAnalisesK(backend.resultado) &&
      this.confereRanking(backend.resultado);
    return { estado: confere ? 'confere' : 'diverge', tempoMs: backend.resultado.tempoMs, resultado: backend.resultado };
  });

  /** Confere matriz de k (RF012), correlação (RF013) e regressões (RF014) com o backend. */
  private confereAnalisesK(remoto: AnaliseBackendResumo): boolean {
    const proximo = (a: number | null | undefined, b: number | null | undefined) =>
      a === b || (a !== null && a !== undefined && b !== null && b !== undefined && Math.abs(a - b) < 1e-9);
    const k = this.kSummaryStats();
    const corr = this.correlationMatrix();
    const regs = this.anovaResults();
    if (!remoto.kSummary || !remoto.correlacao || !remoto.regressoes) return false;
    return (
      k.estagios.length === remoto.kSummary.estagios.length &&
      k.estagios.every((e, i) => proximo(e.media, remoto.kSummary.estagios[i].media) && proximo(e.ep, remoto.kSummary.estagios[i].ep)) &&
      corr.comK.every((c, i) => proximo(c.r, remoto.correlacao.comK?.[i]?.r) && proximo(c.p, remoto.correlacao.comK?.[i]?.p)) &&
      regs.length === remoto.regressoes.length &&
      regs.every((r, i) => proximo(r.b, remoto.regressoes[i].b) && proximo(r.anova.regressao.f, remoto.regressoes[i].anova.regressao.f))
    );
  }

  /** RF017: o backend devolve o ranking por Podoler & Rogers; a ordem dos estágios deve coincidir. */
  private confereRanking(remoto: AnaliseBackendResumo): boolean {
    if (!remoto.ranking) return true;
    const local = computeCriticalityRanking(this.meanLifeTable(), this.kSummaryStats(), this.criticalStageAnalysis(), 'podoler');
    return (
      local.estagios.length === remoto.ranking.estagios.length &&
      local.estagios.every((e, i) => e.codigo === remoto.ranking!.estagios[i].codigo && Math.abs(e.score - remoto.ranking!.estagios[i].score) < 1e-6)
    );
  }

  constructor() {
    // Recalcula no backend (POST /api/analise/calcular) com debounce sempre que a coleta muda.
    effect((onCleanup) => {
      const atual = this.payloadAnalise();
      if (!atual) return;
      const timer = setTimeout(() => {
        this.http.post<AnaliseBackendResumo>(`${this.api}/analise/calcular`, atual.payload).subscribe({
          next: (resultado) => {
            this.analiseBackendFalhou.set(false);
            this.analiseBackend.set({ assinatura: atual.assinatura, resultado });
          },
          error: () => this.analiseBackendFalhou.set(true),
        });
      }, 600);
      onCleanup(() => clearTimeout(timer));
    });
  }

  // ---------------------------------------------------------------------------------------
  // Carga e navegação
  // ---------------------------------------------------------------------------------------

  async carregarCenariosDoBackend(): Promise<void> {
    this.carregando.set(true);
    try {
      const lista = await firstValueFrom(this.http.get<CenarioAnalitico[]>(`${this.api}/cenarios`));
      this.cenarios.set(lista);
      this.falhaConexao.set(null);
      const ativo = lista.find((c) => c.id === this.cenarioAtivoId()) ?? lista.find((c) => c.ativo) ?? lista[0] ?? null;
      this.cenarioAtivoId.set(ativo?.id ?? null);
    } catch (erro) {
      const mensagem = mensagemDeErro(erro, 'Falha ao carregar cenários');
      this.falhaConexao.set(mensagem);
      this.notificacao.erro(mensagem);
    } finally {
      this.carregando.set(false);
    }
  }

  irParaAba(aba: AbaId): void {
    this.abaAtiva.set(aba);
  }

  selecionarTalhao(indice: number): void {
    this.selectedPlotIndex.set(Math.max(0, indice));
  }

  setUseSpreadsheet100rx(valor: boolean): void {
    this.useSpreadsheet100rx.set(valor);
  }

  /** RN003: ativa o cenário no banco, carrega talhões/amostras e abre a aba de Coleta. */
  async abrirColeta(id: string, aba: AbaId = 1): Promise<void> {
    if (id !== this.cenarioAtivoId() || !this.cenarioAtivo()?.ativo) {
      const ok = await this.executar(async () => {
        const cenario = await firstValueFrom(this.http.patch<CenarioAnalitico>(`${this.api}/cenarios/${id}/ativar`, {}));
        this.cenarios.update((lista) => lista.map((c) => (c.id === id ? cenario : { ...c, ativo: false })));
        this.cenarioAtivoId.set(id);
        this.selectedPlotIndex.set(0);
        this.notificacao.sucesso(
          `Cenário "${cenario.nome}" carregado do banco (${cenario.numTalhoes} talhões × ${cenario.numAmostrasPorTalhao} amostras).`,
        );
      }, 'Falha ao abrir a coleta');
      if (!ok) return;
    }
    this.abaAtiva.set(aba);
  }

  // ---------------------------------------------------------------------------------------
  // CRUD de cenários
  // ---------------------------------------------------------------------------------------

  async criarCenario(payload: CriarCenarioPayload): Promise<CenarioAnalitico | null> {
    let criado: CenarioAnalitico | null = null;
    await this.executar(async () => {
      criado = await firstValueFrom(this.http.post<CenarioAnalitico>(`${this.api}/cenarios`, payload));
      const novo = criado;
      this.cenarios.update((lista) => [novo, ...lista.map((c) => ({ ...c, ativo: false }))]);
      this.cenarioAtivoId.set(novo.id);
      this.selectedPlotIndex.set(0);
      this.abaAtiva.set(1);
      this.notificacao.sucesso(
        `Cenário "${novo.nome}" criado no banco com ${novo.numTalhoes} talhões × ${novo.numAmostrasPorTalhao} amostras` +
          (payload.gerarDadosDemo ? ' e dados experimentais gerados.' : ' e planilha zerada.'),
      );
    }, 'Falha ao criar o cenário');
    return criado;
  }

  async atualizarMetadadosCenario(id: string, dados: MetadadosCenarioPayload): Promise<boolean> {
    return this.executar(async () => {
      const cenario = await firstValueFrom(this.http.put<CenarioAnalitico>(`${this.api}/cenarios/${id}`, dados));
      this.substituirCenario(cenario);
      this.notificacao.sucesso(`Dados do cenário "${cenario.nome}" atualizados.`);
    }, 'Falha ao salvar os dados do cenário');
  }

  async duplicarCenario(id: string): Promise<CenarioAnalitico | null> {
    let copia: CenarioAnalitico | null = null;
    await this.executar(async () => {
      copia = await firstValueFrom(this.http.post<CenarioAnalitico>(`${this.api}/cenarios/${id}/duplicar`, {}));
      const nova = copia;
      this.cenarios.update((lista) => this.ordenarPorCriacao([nova, ...lista]));
      this.notificacao.sucesso(`Cenário duplicado: "${nova.nome}" (fases, talhões, amostras e contagens clonados).`);
    }, 'Falha ao duplicar o cenário');
    return copia;
  }

  async excluirCenario(id: string): Promise<boolean> {
    return this.executar(async () => {
      const nome = this.cenarios().find((c) => c.id === id)?.nome ?? id;
      const resposta = await firstValueFrom(
        this.http.delete<{ mensagem: string; cenarioAtivoId: string | null }>(`${this.api}/cenarios/${id}`),
      );
      this.cenarios.update((lista) => lista.filter((c) => c.id !== id));
      if (this.cenarioAtivoId() === id) {
        const novoAtivo = resposta.cenarioAtivoId ?? this.cenarios()[0]?.id ?? null;
        this.cenarioAtivoId.set(novoAtivo);
        this.cenarios.update((lista) => lista.map((c) => ({ ...c, ativo: c.id === novoAtivo })));
        this.selectedPlotIndex.set(0);
      }
      this.notificacao.sucesso(`Cenário "${nome}" excluído com seus talhões, amostras e contagens.`);
    }, 'Falha ao excluir o cenário');
  }

  async restaurarPadrao(): Promise<void> {
    await this.executar(async () => {
      await firstValueFrom(this.http.post(`${this.api}/database/seed`, {}));
      this.cenarioAtivoId.set(null);
      this.selectedPlotIndex.set(0);
      await this.carregarCenariosDoBackend();
      this.abaAtiva.set(0);
      this.notificacao.sucesso('Carga inicial do script.sql restaurada no PostgreSQL.');
    }, 'Falha ao restaurar a carga padrão');
  }

  // ---------------------------------------------------------------------------------------
  // Coleta: células, talhões, fases e dimensionamento
  // ---------------------------------------------------------------------------------------

  /** RN014: atualiza o sinal na hora e persiste a célula (PATCH) com debounce. */
  updateSampleValue(numeroTalhao: number, codigoFase: string, indiceAmostra: number, valor: number): void {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    const quantidade = Number.isFinite(valor) ? Math.max(0, Math.round(valor)) : 0;

    this.atualizarCenarioLocal(cenario.id, (c) => ({
      ...c,
      talhoes: c.talhoes.map((t) =>
        t.numero !== numeroTalhao
          ? t
          : {
              ...t,
              contagens: {
                ...t.contagens,
                [codigoFase]: (t.contagens[codigoFase] ?? []).map((v, i) => (i === indiceAmostra ? quantidade : v)),
              },
            },
      ),
    }));

    const chave = `${cenario.id}|${numeroTalhao}|${codigoFase}|${indiceAmostra}`;
    const anterior = this.celulasPendentes.get(chave);
    if (anterior) clearTimeout(anterior);
    this.celulasPendentes.set(
      chave,
      setTimeout(() => {
        this.celulasPendentes.delete(chave);
        this.operacoesPendentes.update((n) => n + 1);
        this.http
          .patch<{ atualizadoEm: string }>(`${this.api}/cenarios/${cenario.id}/talhoes/${numeroTalhao}/contagem`, {
            codigoFase,
            indiceAmostra,
            quantidade,
          })
          .subscribe({
            next: (r) => {
              this.atualizarCenarioLocal(cenario.id, (c) => ({ ...c, atualizadoEm: r.atualizadoEm }));
              this.operacoesPendentes.update((n) => n - 1);
            },
            error: (erro) => {
              this.operacoesPendentes.update((n) => n - 1);
              this.notificacao.erro(mensagemDeErro(erro, 'Contagem não salva'));
              void this.recarregarCenario(cenario.id);
            },
          });
      }, 350),
    );
  }

  async addPlot(): Promise<void> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    const talhoes = this.talhoes();
    const numero = talhoes.reduce((max, t) => Math.max(max, t.numero), 0) + 1;
    const referencia = this.talhaoSelecionado();
    const ok = await this.sincronizar(
      cenario,
      (estrutura) => ({
        ...estrutura,
        talhoes: [
          ...estrutura.talhoes,
          {
            numero,
            nome: `Talhão ${numero}`,
            areaExperimentalId: referencia?.areaExperimentalId ?? cenario.areaExperimentalId,
            contagens: this.contagensZeradas(cenario.fases, cenario.numAmostrasPorTalhao),
          },
        ],
      }),
      `Talhão ${numero} criado no banco com ${cenario.numAmostrasPorTalhao} amostras georreferenciadas.`,
    );
    if (ok) this.selectedPlotIndex.set(this.talhoes().length - 1);
  }

  async removePlot(numero: number): Promise<void> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    if (cenario.talhoes.length <= 2) {
      this.notificacao.erro('O cenário precisa de no mínimo 2 talhões para a regressão estatística.');
      return;
    }
    const ok = await this.sincronizar(
      cenario,
      (estrutura) => ({ ...estrutura, talhoes: estrutura.talhoes.filter((t) => t.numero !== numero) }),
      `Talhão ${numero} excluído. Os talhões seguintes foram renumerados.`,
    );
    if (ok) this.selectedPlotIndex.set(Math.max(0, Math.min(this.indiceTalhao(), this.talhoes().length - 1)));
  }

  /** Insere um estágio intermediário (padrão: antes do Adulto) com contagens zeradas. */
  async addStage(codigo: string, label: string, antesDe?: string): Promise<boolean> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return false;
    const limpo = codigo.trim();
    if (!/^[A-Za-zÀ-ÿ0-9_-]{1,20}$/.test(limpo)) {
      this.notificacao.erro('Código do estágio inválido: use letras e números (até 20 caracteres), ex.: N5, L5, Pu.');
      return false;
    }
    if (cenario.fases.some((f) => f.codigo.toLowerCase() === limpo.toLowerCase())) {
      this.notificacao.erro(`O estágio "${limpo}" já existe neste cenário.`);
      return false;
    }
    const fases = [...cenario.fases].sort((a, b) => a.ordem - b.ordem);
    const terminal = fases[fases.length - 1];
    const alvo = fases.find((f) => f.codigo === antesDe && !f.isInitial) ?? terminal;
    const posicao = fases.indexOf(alvo);
    const nome = label.trim() || limpo;
    const imaturosDepois = fases.filter((f) => !f.isInitial && !f.isTerminal).length + 1;

    return this.sincronizar(
      cenario,
      (estrutura) => {
        const novasFases = [...estrutura.fases];
        novasFases.splice(posicao, 0, { codigo: limpo, label: nome });
        return {
          ...estrutura,
          fases: novasFases,
          talhoes: estrutura.talhoes.map((t) => ({
            ...t,
            contagens: { ...t.contagens, [limpo]: new Array<number>(cenario.numAmostrasPorTalhao).fill(0) },
          })),
        };
      },
      `Estágio ${nome} adicionado no banco! O ciclo agora possui ${imaturosDepois} estágios imaturos.`,
    );
  }

  async removeStage(codigo: string): Promise<void> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    const fase = cenario.fases.find((f) => f.codigo === codigo);
    if (!fase || fase.isInitial || fase.isTerminal) {
      this.notificacao.erro('Somente estágios intermediários podem ser removidos (Ovo e Adulto definem L0 e os sobreviventes).');
      return;
    }
    await this.sincronizar(
      cenario,
      (estrutura) => ({
        ...estrutura,
        fases: estrutura.fases.filter((f) => f.codigo !== codigo),
        talhoes: estrutura.talhoes.map((t) => {
          const contagens = { ...t.contagens };
          delete contagens[codigo];
          return { ...t, contagens };
        }),
      }),
      `Estágio ${fase.label} removido do cenário e do banco.`,
    );
  }

  /** "Dimensionar Amostragem": ajusta T talhões e A amostras por talhão. */
  async redimensionar(numTalhoes: number, numAmostras: number): Promise<boolean> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return false;
    const atuais = [...cenario.talhoes].sort((a, b) => a.numero - b.numero);
    const ok = await this.sincronizar(
      cenario,
      (estrutura) => {
        const talhoes = Array.from({ length: numTalhoes }, (_, i) => {
          const existente = estrutura.talhoes[i];
          if (existente) {
            return {
              ...existente,
              amostras: (existente.amostras ?? []).filter((a) => a.indice < numAmostras),
              contagens: this.ajustarContagens(existente.contagens, cenario.fases, numAmostras),
            };
          }
          return {
            nome: `Talhão ${i + 1}`,
            areaExperimentalId: atuais[atuais.length - 1]?.areaExperimentalId ?? cenario.areaExperimentalId,
            contagens: this.contagensZeradas(cenario.fases, numAmostras),
          };
        });
        return { ...estrutura, numAmostrasPorTalhao: numAmostras, talhoes };
      },
      `Amostragem redimensionada para ${numTalhoes} talhões × ${numAmostras} amostras (${numTalhoes * numAmostras} pontos).`,
    );
    if (ok) this.selectedPlotIndex.set(Math.min(this.indiceTalhao(), numTalhoes - 1));
    return ok;
  }

  /** RF009: aplica blocos importados (substituir, acrescentar ou 1 talhão) e sincroniza com PUT /coleta. */
  async importFromTSV(blocos: BlocoImportado[], modo: ModoImportacao, numeroAlvo?: number): Promise<boolean> {
    const cenario = this.cenarioAtivo();
    if (!cenario || blocos.length === 0) return false;
    const fases = [...cenario.fases].sort((a, b) => a.ordem - b.ordem);
    const maiorBloco = Math.max(...blocos.map((b) => b.numAmostras));
    const numAmostras = modo === 'replace' ? maiorBloco : Math.max(cenario.numAmostrasPorTalhao, maiorBloco);
    if (modo === 'replace' && blocos.length < 2) {
      this.notificacao.erro('Para substituir todos os talhões informe pelo menos 2 blocos (mínimo de 2 talhões).');
      return false;
    }

    const contagensDoBloco = (bloco: BlocoImportado) => this.ajustarContagens(bloco.contagens, fases, numAmostras);

    return this.sincronizar(
      cenario,
      (estrutura) => {
        const existentes = estrutura.talhoes.map((t) => ({
          ...t,
          amostras: (t.amostras ?? []).filter((a) => a.indice < numAmostras),
          contagens: this.ajustarContagens(t.contagens, fases, numAmostras),
        }));
        let talhoes: EstruturaColetaPayload['talhoes'] = existentes;
        if (modo === 'replace') {
          talhoes = blocos.map((bloco, i) => ({
            numero: existentes[i]?.numero,
            nome: `Talhão ${i + 1}`,
            areaExperimentalId: existentes[i]?.areaExperimentalId ?? existentes[existentes.length - 1]?.areaExperimentalId ?? null,
            amostras: existentes[i]?.amostras,
            contagens: contagensDoBloco(bloco),
          }));
        } else if (modo === 'append') {
          const ultimo = existentes[existentes.length - 1];
          talhoes = [
            ...existentes,
            ...blocos.map((bloco, i) => ({
              nome: `Talhão ${existentes.length + i + 1}`,
              areaExperimentalId: ultimo?.areaExperimentalId ?? null,
              contagens: contagensDoBloco(bloco),
            })),
          ];
        } else {
          talhoes = existentes.map((t) => (t.numero === numeroAlvo ? { ...t, contagens: contagensDoBloco(blocos[0]) } : t));
        }
        return { ...estrutura, numAmostrasPorTalhao: numAmostras, talhoes };
      },
      modo === 'replace'
        ? `Importação concluída: ${blocos.length} talhões substituídos (${numAmostras} amostras por talhão).`
        : modo === 'append'
          ? `Importação concluída: ${blocos.length} talhão(ões) acrescentado(s) ao cenário.`
          : `Importação concluída: contagens do Talhão ${numeroAlvo} atualizadas.`,
    );
  }

  // ---------------------------------------------------------------------------------------
  // Georreferenciamento
  // ---------------------------------------------------------------------------------------

  /** RN012: translada o talhão para a coordenada clicada mantendo a dispersão das amostras. */
  async movePlotToCoordinates(numeroTalhao: number, latitude: number, longitude: number): Promise<void> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    this.atualizarCenarioLocal(cenario.id, (c) => ({
      ...c,
      talhoes: c.talhoes.map((t) => {
        if (t.numero !== numeroTalhao || t.amostras.length === 0) return t;
        const cLat = t.amostras.reduce((s, a) => s + a.latitude, 0) / t.amostras.length;
        const cLng = t.amostras.reduce((s, a) => s + a.longitude, 0) / t.amostras.length;
        return {
          ...t,
          amostras: t.amostras.map((a) => ({ ...a, latitude: a.latitude + (latitude - cLat), longitude: a.longitude + (longitude - cLng) })),
        };
      }),
    }));
    await this.executar(async () => {
      const atualizado = await firstValueFrom(
        this.http.post<CenarioAnalitico>(`${this.api}/cenarios/${cenario.id}/talhoes/${numeroTalhao}/mover-regiao`, {
          latitude,
          longitude,
        }),
      );
      this.substituirCenario(atualizado);
    }, 'Falha ao mover o talhão', cenario.id);
  }

  async movePlotToArea(numeroTalhao: number, areaExperimentalId: string, nomeArea: string): Promise<void> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    await this.executar(async () => {
      const atualizado = await firstValueFrom(
        this.http.post<CenarioAnalitico>(`${this.api}/cenarios/${cenario.id}/talhoes/${numeroTalhao}/mover-regiao`, {
          areaExperimentalId,
        }),
      );
      this.substituirCenario(atualizado);
      this.notificacao.sucesso(`Talhão ${numeroTalhao} realocado para ${nomeArea}.`);
    }, 'Falha ao realocar o talhão', cenario.id);
  }

  async updateSampleCoordinates(numeroTalhao: number, indiceAmostra: number, latitude: number, longitude: number): Promise<void> {
    const cenario = this.cenarioAtivo();
    if (!cenario) return;
    this.atualizarCenarioLocal(cenario.id, (c) => ({
      ...c,
      talhoes: c.talhoes.map((t) =>
        t.numero !== numeroTalhao
          ? t
          : { ...t, amostras: t.amostras.map((a) => (a.indice === indiceAmostra ? { ...a, latitude, longitude } : a)) },
      ),
    }));
    await this.executar(async () => {
      const atualizado = await firstValueFrom(
        this.http.patch<CenarioAnalitico>(`${this.api}/cenarios/${cenario.id}/talhoes/${numeroTalhao}/amostras/${indiceAmostra}`, {
          latitude,
          longitude,
        }),
      );
      this.substituirCenario(atualizado);
    }, 'Falha ao salvar a coordenada', cenario.id);
  }

  // ---------------------------------------------------------------------------------------
  // Sincronização com o backend
  // ---------------------------------------------------------------------------------------

  /** Envia a estrutura completa (fases, talhões, amostras e contagens) via PUT /api/cenarios/:id/coleta. */
  async sincronizarCenarioAtivoNoBackend(transformar: (estrutura: EstruturaColetaPayload) => EstruturaColetaPayload = (e) => e): Promise<boolean> {
    const cenario = this.cenarioAtivo();
    return cenario ? this.sincronizar(cenario, transformar) : false;
  }

  estruturaDe(cenario: CenarioAnalitico): EstruturaColetaPayload {
    return {
      numAmostrasPorTalhao: cenario.numAmostrasPorTalhao,
      fases: [...cenario.fases].sort((a, b) => a.ordem - b.ordem).map((f) => ({ codigo: f.codigo, label: f.label })),
      talhoes: [...cenario.talhoes]
        .sort((a, b) => a.numero - b.numero)
        .map((t) => ({
          numero: t.numero,
          nome: t.nome,
          areaExperimentalId: t.areaExperimentalId,
          amostras: t.amostras.map((a) => ({ ...a })),
          contagens: Object.fromEntries(Object.entries(t.contagens).map(([k, v]) => [k, [...v]])),
        })),
    };
  }

  private async sincronizar(
    cenario: CenarioAnalitico,
    transformar: (estrutura: EstruturaColetaPayload) => EstruturaColetaPayload,
    mensagem?: string,
  ): Promise<boolean> {
    this.cancelarCelulasPendentes(cenario.id);
    const payload = transformar(this.estruturaDe(cenario));
    return this.executar(async () => {
      const atualizado = await firstValueFrom(this.http.put<CenarioAnalitico>(`${this.api}/cenarios/${cenario.id}/coleta`, payload));
      this.substituirCenario(atualizado);
      if (mensagem) this.notificacao.sucesso(mensagem);
    }, 'Falha ao sincronizar a coleta', cenario.id);
  }

  private async recarregarCenario(id: string): Promise<void> {
    try {
      const cenario = await firstValueFrom(this.http.get<CenarioAnalitico>(`${this.api}/cenarios/${id}`));
      this.substituirCenario(cenario);
    } catch {
      /* mantém o estado atual; a notificação de erro já foi exibida */
    }
  }

  private async executar(acao: () => Promise<void>, contextoErro: string, recarregarId?: string): Promise<boolean> {
    this.operacoesPendentes.update((n) => n + 1);
    try {
      await acao();
      return true;
    } catch (erro) {
      this.notificacao.erro(mensagemDeErro(erro, contextoErro));
      if (recarregarId) await this.recarregarCenario(recarregarId);
      return false;
    } finally {
      this.operacoesPendentes.update((n) => n - 1);
    }
  }

  private cancelarCelulasPendentes(cenarioId: string): void {
    for (const [chave, timer] of this.celulasPendentes) {
      if (chave.startsWith(`${cenarioId}|`)) {
        clearTimeout(timer);
        this.celulasPendentes.delete(chave);
      }
    }
  }

  private substituirCenario(cenario: CenarioAnalitico): void {
    this.cenarios.update((lista) => lista.map((c) => (c.id === cenario.id ? { ...cenario, ativo: c.ativo || cenario.ativo } : c)));
  }

  private atualizarCenarioLocal(id: string, alterar: (c: CenarioAnalitico) => CenarioAnalitico): void {
    this.cenarios.update((lista) => lista.map((c) => (c.id === id ? alterar(c) : c)));
  }

  private ordenarPorCriacao(lista: CenarioAnalitico[]): CenarioAnalitico[] {
    return [...lista].sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : a.criadoEm > b.criadoEm ? -1 : a.id.localeCompare(b.id)));
  }

  private contagensZeradas(fases: StageDef[], numAmostras: number): ContagensPorFase {
    return Object.fromEntries(fases.map((f) => [f.codigo, new Array<number>(numAmostras).fill(0)]));
  }

  private ajustarContagens(contagens: ContagensPorFase, fases: StageDef[], numAmostras: number): ContagensPorFase {
    return Object.fromEntries(
      fases.map((f) => {
        const valores = contagens[f.codigo] ?? [];
        return [f.codigo, Array.from({ length: numAmostras }, (_, i) => Math.max(0, Math.round(Number(valores[i] ?? 0)) || 0))];
      }),
    );
  }

  private assinar(texto: string): string {
    let hash = 5381;
    for (let i = 0; i < texto.length; i++) {
      hash = ((hash << 5) + hash + texto.charCodeAt(i)) | 0;
    }
    return `${texto.length}:${hash >>> 0}`;
  }
}
