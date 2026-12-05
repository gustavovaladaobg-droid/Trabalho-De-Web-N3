import { Component, computed, inject, signal } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe } from '../formatacao';
import { CorrelationCell, Significancia } from '../life-table.models';
import { ConferenciaBackendComponent } from './conferencia-backend.component';

/**
 * Aba 5 (CorrelacaoRegressaoComponent)
 *  - RF013 (Parte A): matriz triangular inferior de Pearson (r) entre os estágios imaturos e Ktotal,
 *    com teste t de Student (gl = n − 2) e valor-p bilateral exato (beta incompleta regularizada).
 *  - RF014 (Parte B): regressão linear simples k̂x = a + b·Ktotal do estágio selecionado, com
 *    estatísticas da regressão, quadro de ANOVA (F de Snedecor) e coeficientes com IC 95%.
 */
@Component({
  selector: 'app-correlacao-regressao',
  imports: [NumPipe, ConferenciaBackendComponent],
  templateUrl: './correlacao-regressao.component.html',
  styleUrl: './correlacao-regressao.component.scss',
})
export class CorrelacaoRegressaoComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly correlacao = this.lifeTable.correlationMatrix;
  protected readonly regressoes = this.lifeTable.anovaResults;
  protected readonly critico = computed(() => this.lifeTable.criticalStageAnalysis().critico);

  /** StageAnovaTabs: estágio inspecionado (0..F − 2). */
  protected readonly selectedStageIdx = signal(0);
  protected readonly indiceEstagio = computed(() => Math.min(this.selectedStageIdx(), Math.max(this.regressoes().length - 1, 0)));
  protected readonly regressao = computed(() => this.regressoes()[this.indiceEstagio()] ?? null);

  /** Linhas da matriz triangular inferior: cada variável com as células até a diagonal. */
  protected readonly linhasMatriz = computed(() => {
    const { variaveis, matriz } = this.correlacao();
    return variaveis.map((v, i) => ({ ...v, celulas: matriz[i].slice(0, i + 1) }));
  });

  protected readonly significativos = computed(() => this.correlacao().comK.filter((c) => c.significancia !== 'ns').length);

  protected selecionarEstagio(indice: number): void {
    this.selectedStageIdx.set(indice);
  }

  /** Fundo da célula conforme a intensidade e o sinal de r (verde = positivo, terracota = negativo). */
  protected corCelula(cel: CorrelationCell, diagonal: boolean): string {
    if (diagonal) return 'var(--surface-3)';
    const intensidade = Math.min(Math.abs(cel.r), 1);
    const alfa = (0.08 + intensidade * 0.55).toFixed(3);
    return cel.r >= 0 ? `rgba(62, 115, 80, ${alfa})` : `rgba(180, 67, 47, ${alfa})`;
  }

  protected corTexto(cel: CorrelationCell, diagonal: boolean): string {
    return !diagonal && Math.abs(cel.r) >= 0.7 ? '#fffaf1' : 'var(--ink)';
  }

  protected rotuloSignificancia(s: Significancia): string {
    return s === '**' ? 'Significativo 1% **' : s === '*' ? 'Significativo 5% *' : 'Não significativo ns';
  }

  protected sinal(valor: number): string {
    return valor < 0 ? '−' : '+';
  }

  protected abs(valor: number): number {
    return Math.abs(valor);
  }

  /** "Ovo (Ov)" já traz o código; "Ninfa 5" vira "Ninfa 5 (N5)". */
  protected rotulo(label: string | undefined, codigo: string | undefined): string {
    const nome = label ?? '';
    if (!codigo || nome.includes(`(${codigo})`)) return nome || codigo || '';
    return nome ? `${nome} (${codigo})` : codigo;
  }
}
