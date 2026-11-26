import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelecaoContextService } from '../selecao-context.service';
import { LifeTableService } from '../life-table.service';
import { CulturaInfo, PragaInfo } from '../culturas-pragas.models';

/**
 * RF001 a RF003: assistente modal em 3 etapas
 * (1) cultura hospedeira, (2) praga-alvo e (3) identificação e dimensionamento amostral.
 */
@Component({
  selector: 'app-tela-inicial-selecao',
  imports: [FormsModule],
  templateUrl: './tela-inicial-selecao.component.html',
  styleUrl: './tela-inicial-selecao.component.scss',
})
export class TelaInicialSelecaoComponent {
  protected readonly selecao = inject(SelecaoContextService);
  private readonly lifeTable = inject(LifeTableService);

  static readonly LIMITES_TALHOES = { min: 2, max: 50 };
  static readonly LIMITES_AMOSTRAS = { min: 1, max: 100 };
  protected readonly atalhosTalhoes = [5, 7, 10, 12, 15, 20];
  protected readonly atalhosAmostras = [5, 10, 15, 20, 25, 30];
  protected readonly limitesTalhoes = TelaInicialSelecaoComponent.LIMITES_TALHOES;
  protected readonly limitesAmostras = TelaInicialSelecaoComponent.LIMITES_AMOSTRAS;

  protected readonly etapa = this.selecao.etapa;
  protected readonly cultura = this.selecao.culturaSelecionada;
  protected readonly praga = this.selecao.pragaSelecionada;

  // Etapa 3: identificação e dimensionamento
  protected readonly nomeCenario = signal('');
  protected readonly criadoPor = signal('');
  protected readonly areaId = signal<string>('');
  protected readonly numTalhoes = signal(10);
  protected readonly numAmostras = signal(10);
  protected readonly observacoes = signal('');
  protected readonly criando = signal<'demo' | 'zerado' | null>(null);
  protected readonly tentouEnviar = signal(false);

  protected readonly podeFechar = computed(() => this.lifeTable.cenarios().length > 0);
  protected readonly qtdFases = computed(() => this.praga()?.fasesSugeridas.length ?? 0);
  protected readonly totalPontos = computed(() => this.numTalhoes() * this.numAmostras());
  protected readonly totalCelulas = computed(() => this.totalPontos() * this.qtdFases());
  protected readonly erros = computed(() => {
    const lista: string[] = [];
    if (!this.nomeCenario().trim()) lista.push('Informe o nome do cenário analítico.');
    if (this.nomeCenario().trim().length > 220) lista.push('O nome do cenário aceita até 220 caracteres.');
    if (!this.criadoPor().trim()) lista.push('Informe o usuário / agrônomo responsável.');
    if (!this.dentro(this.numTalhoes(), this.limitesTalhoes)) lista.push('Número de talhões deve ficar entre 2 e 50.');
    if (!this.dentro(this.numAmostras(), this.limitesAmostras)) lista.push('Amostras por talhão devem ficar entre 1 e 100.');
    if (!this.areaId()) lista.push('Selecione a área experimental da UniRV.');
    return lista;
  });

  constructor() {
    // Ao chegar na etapa 3, sugere nome, responsável e área a partir do cenário ativo.
    effect(() => {
      const praga = this.praga();
      const cultura = this.cultura();
      if (this.etapa() !== 3 || !praga || !cultura) return;
      untracked(() => {
        this.nomeCenario.set(`Monitoramento ${praga.nomeComum} em ${cultura.nome} (UniRV)`);
        const ativo = this.lifeTable.cenarioAtivo();
        if (!this.criadoPor()) {
          this.criadoPor.set(ativo?.usuarioNome ?? this.selecao.usuarios()[0]?.nome ?? '');
        }
        if (!this.areaId()) {
          this.areaId.set(ativo?.areaExperimentalId ?? this.selecao.areas()[0]?.id ?? '');
        }
        this.tentouEnviar.set(false);
      });
    });
  }

  protected escolherCultura(cultura: CulturaInfo): void {
    this.selecao.selecionarCultura(cultura);
  }

  protected escolherPraga(praga: PragaInfo): void {
    this.selecao.selecionarPraga(praga);
  }

  protected ajustar(alvo: 'talhoes' | 'amostras', delta: number): void {
    const sinal = alvo === 'talhoes' ? this.numTalhoes : this.numAmostras;
    const limites = alvo === 'talhoes' ? this.limitesTalhoes : this.limitesAmostras;
    sinal.set(Math.min(limites.max, Math.max(limites.min, Math.round((sinal() || 0) + delta))));
  }

  protected definir(alvo: 'talhoes' | 'amostras', valor: number | string | null): void {
    const numero = Math.round(Number(valor));
    (alvo === 'talhoes' ? this.numTalhoes : this.numAmostras).set(Number.isFinite(numero) ? numero : 0);
  }

  protected corrigir(alvo: 'talhoes' | 'amostras'): void {
    this.ajustar(alvo, 0);
  }

  protected async confirmarParametrizacao(gerarDadosDemo: boolean): Promise<void> {
    this.tentouEnviar.set(true);
    const cultura = this.cultura();
    const praga = this.praga();
    if (!cultura || !praga || this.erros().length > 0 || this.criando()) return;

    this.criando.set(gerarDadosDemo ? 'demo' : 'zerado');
    const criado = await this.lifeTable.criarCenario({
      nome: this.nomeCenario().trim(),
      usuarioNome: this.criadoPor().trim(),
      culturaId: cultura.id,
      pragaId: praga.id,
      areaExperimentalId: this.areaId() || null,
      numTalhoes: this.numTalhoes(),
      numAmostrasPorTalhao: this.numAmostras(),
      observacoes: this.observacoes().trim() || null,
      gerarDadosDemo,
    });
    this.criando.set(null);
    if (criado) {
      this.observacoes.set('');
      this.selecao.fecharAssistente();
    }
  }

  protected fechar(): void {
    if (this.podeFechar()) this.selecao.fecharAssistente();
  }

  protected fasesResumo(praga: PragaInfo): string {
    return praga.fasesSugeridas.map((f) => f.codigo).join(' → ');
  }

  private dentro(valor: number, limites: { min: number; max: number }): boolean {
    return Number.isInteger(valor) && valor >= limites.min && valor <= limites.max;
  }
}
