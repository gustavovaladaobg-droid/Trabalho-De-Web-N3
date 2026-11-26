import { Component, ElementRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LifeTableService } from '../life-table.service';
import { SelecaoContextService } from '../selecao-context.service';
import { MapaColetaComponent } from './mapa-coleta.component';
import { NumPipe, PctPipe } from '../formatacao';

interface ProximoEstagio {
  codigo: string;
  label: string;
  antesDe: string;
  rotuloBotao: string;
}

/**
 * RF006: Coleta & Amostras. Gestão das fases do ciclo de vida, seletor de talhões e matriz
 * editável de contagens (fases × amostras) com soma Lx automática e persistência imediata.
 */
@Component({
  selector: 'app-coleta-dados',
  imports: [FormsModule, MapaColetaComponent, NumPipe, PctPipe],
  templateUrl: './coleta-dados.component.html',
  styleUrl: './coleta-dados.component.scss',
})
export class ColetaDadosComponent {
  protected readonly lifeTable = inject(LifeTableService);
  protected readonly selecao = inject(SelecaoContextService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly cenario = this.lifeTable.cenarioAtivo;
  protected readonly fases = this.lifeTable.fases;
  protected readonly talhoes = this.lifeTable.talhoes;
  protected readonly talhao = this.lifeTable.talhaoSelecionado;
  protected readonly tabela = this.lifeTable.tabelaTalhaoSelecionado;
  protected readonly indiceTalhao = this.lifeTable.indiceTalhao;

  // Dimensionamento
  protected readonly dimTalhoes = signal(10);
  protected readonly dimAmostras = signal(10);

  // Novo estágio
  protected readonly novoCodigo = signal('');
  protected readonly novoNome = signal('');
  protected readonly novoAntesDe = signal('');
  protected readonly ocupado = signal(false);

  protected readonly amostraFoco = signal(0);

  protected readonly indices = computed(() => Array.from({ length: this.cenario()?.numAmostrasPorTalhao ?? 0 }, (_, i) => i));
  protected readonly fasesInsercao = computed(() => this.fases().filter((f) => !f.isInitial));
  protected readonly areaDoTalhao = computed(() => this.selecao.area(this.talhao()?.areaExperimentalId));
  protected readonly dimensoesAlteradas = computed(() => {
    const c = this.cenario();
    return !!c && (this.dimTalhoes() !== c.numTalhoes || this.dimAmostras() !== c.numAmostrasPorTalhao);
  });

  /** Sugere o próximo estágio da série (ex.: N5 após N4, L5 antes da Pupa). */
  protected readonly proximoEstagio = computed<ProximoEstagio>(() => {
    const fases = this.fases();
    const terminal = fases[fases.length - 1];
    const intermediarias = fases.filter((f) => !f.isInitial && !f.isTerminal);
    const numeradas = intermediarias
      .map((f, i) => ({ fase: f, posicao: i, m: /^([A-Za-z]+)(\d+)$/.exec(f.codigo) }))
      .filter((x) => x.m !== null);
    const ultima = numeradas[numeradas.length - 1];
    const prefixo = ultima?.m?.[1] ?? 'N';
    const maior = numeradas.filter((x) => x.m?.[1] === prefixo).reduce((max, x) => Math.max(max, Number(x.m?.[2] ?? 0)), 0);
    const numero = maior + 1;
    const nomes: Record<string, string> = { N: 'Ninfa', L: 'Larva' };
    const base = nomes[prefixo.toUpperCase()] ?? prefixo;
    const posicaoUltima = ultima ? fases.indexOf(ultima.fase) : fases.length - 2;
    const seguinte = fases[posicaoUltima + 1] ?? terminal;
    const codigo = `${prefixo}${numero}`;
    return {
      codigo,
      label: `${base} ${numero} (${codigo})`,
      antesDe: seguinte?.codigo ?? terminal?.codigo ?? '',
      rotuloBotao: `Adicionar ${base} (${codigo})`,
    };
  });

  constructor() {
    // Mantém os campos de dimensionamento alinhados ao cenário carregado.
    effect(() => {
      const c = this.cenario();
      if (!c) return;
      const t = c.numTalhoes;
      const a = c.numAmostrasPorTalhao;
      untracked(() => {
        this.dimTalhoes.set(t);
        this.dimAmostras.set(a);
        if (this.amostraFoco() >= a) this.amostraFoco.set(0);
      });
    });
  }

  // ------------------------------------------------------------------ talhões

  protected selecionarTalhao(indice: number): void {
    this.lifeTable.selecionarTalhao(indice);
  }

  protected async novoTalhao(): Promise<void> {
    this.ocupado.set(true);
    await this.lifeTable.addPlot();
    this.ocupado.set(false);
  }

  protected async excluirTalhao(): Promise<void> {
    const t = this.talhao();
    if (!t) return;
    if (this.talhoes().length <= 2) {
      this.lifeTable.removePlot(t.numero);
      return;
    }
    if (!window.confirm(`Excluir ${t.nome} com suas ${t.amostras.length} amostras e contagens? Os talhões seguintes serão renumerados.`)) return;
    this.ocupado.set(true);
    await this.lifeTable.removePlot(t.numero);
    this.ocupado.set(false);
  }

  // ------------------------------------------------------------------ fases

  protected async adicionarProximo(): Promise<void> {
    const p = this.proximoEstagio();
    this.ocupado.set(true);
    await this.lifeTable.addStage(p.codigo, p.label, p.antesDe);
    this.ocupado.set(false);
  }

  protected async adicionarEstagio(): Promise<void> {
    const codigo = this.novoCodigo().trim();
    if (!codigo) return;
    const nome = this.novoNome().trim();
    const label = nome ? (nome.includes(`(${codigo})`) ? nome : `${nome} (${codigo})`) : codigo;
    this.ocupado.set(true);
    const ok = await this.lifeTable.addStage(codigo, label, this.novoAntesDe() || undefined);
    this.ocupado.set(false);
    if (ok) {
      this.novoCodigo.set('');
      this.novoNome.set('');
    }
  }

  protected async removerEstagio(codigo: string, label: string): Promise<void> {
    if (!window.confirm(`Remover o estágio ${label}? As contagens dessa fase em todos os talhões serão apagadas.`)) return;
    this.ocupado.set(true);
    await this.lifeTable.removeStage(codigo);
    this.ocupado.set(false);
  }

  // ------------------------------------------------------------------ dimensionamento

  protected async dimensionar(): Promise<void> {
    const c = this.cenario();
    if (!c) return;
    const t = Math.round(this.dimTalhoes());
    const a = Math.round(this.dimAmostras());
    if (!(t >= 2 && t <= 50) || !(a >= 1 && a <= 100)) {
      window.alert('Use de 2 a 50 talhões e de 1 a 100 amostras por talhão.');
      return;
    }
    if (t < c.numTalhoes || a < c.numAmostrasPorTalhao) {
      const perdas: string[] = [];
      if (t < c.numTalhoes) perdas.push(`${c.numTalhoes - t} talhão(ões) do final`);
      if (a < c.numAmostrasPorTalhao) perdas.push(`as amostras A${a + 1} a A${c.numAmostrasPorTalhao} de cada talhão`);
      if (!window.confirm(`A redução vai apagar ${perdas.join(' e ')}. Continuar?`)) return;
    }
    this.ocupado.set(true);
    await this.lifeTable.redimensionar(t, a);
    this.ocupado.set(false);
  }

  // ------------------------------------------------------------------ matriz de contagens

  protected valor(codigo: string, indice: number): number {
    return this.talhao()?.contagens[codigo]?.[indice] ?? 0;
  }

  protected aoDigitar(codigo: string, indice: number, evento: Event): void {
    const alvo = evento.target as HTMLInputElement;
    if (alvo.value === '') return;
    const numero = Number(alvo.value);
    if (!Number.isFinite(numero) || numero < 0) return;
    const t = this.talhao();
    if (t) this.lifeTable.updateSampleValue(t.numero, codigo, indice, numero);
  }

  protected aoSair(codigo: string, indice: number, evento: Event): void {
    const alvo = evento.target as HTMLInputElement;
    const numero = Number(alvo.value);
    const corrigido = alvo.value === '' || !Number.isFinite(numero) || numero < 0 ? 0 : Math.round(numero);
    const t = this.talhao();
    if (t && corrigido !== this.valor(codigo, indice)) {
      this.lifeTable.updateSampleValue(t.numero, codigo, indice, corrigido);
    }
    alvo.value = String(this.valor(codigo, indice));
  }

  /** Enter e setas movem o foco entre células, como numa planilha. */
  protected navegar(evento: KeyboardEvent, linha: number, coluna: number): void {
    const destinos: Record<string, [number, number]> = {
      Enter: [linha + 1, coluna],
      ArrowDown: [linha + 1, coluna],
      ArrowUp: [linha - 1, coluna],
    };
    const destino = destinos[evento.key];
    if (!destino) return;
    evento.preventDefault();
    const alvo = this.host.nativeElement.querySelector<HTMLInputElement>(`input[data-cell="${destino[0]}-${destino[1]}"]`);
    alvo?.focus();
    alvo?.select();
  }

  protected focarAmostra(indice: number): void {
    this.amostraFoco.set(indice);
  }

  protected soma(codigo: string): number {
    return (this.talhao()?.contagens[codigo] ?? []).reduce((acc, v) => acc + (v > 0 ? v : 0), 0);
  }
}
