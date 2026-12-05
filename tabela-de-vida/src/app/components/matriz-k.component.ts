import { Component, computed, inject } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe, PctPipe } from '../formatacao';
import { corDaFase } from '../graficos.util';
import { ConferenciaBackendComponent } from './conferencia-backend.component';

/**
 * RF012 (Aba 4): matriz transposta de kx por talhão com a coluna Ktotal = Σkx, destaque do
 * estágio de maior k em cada talhão e rodapé estatístico (Σ, média, DP, EP = DP/√n e % de Ktotal).
 */
@Component({
  selector: 'app-matriz-k',
  imports: [NumPipe, PctPipe, ConferenciaBackendComponent],
  templateUrl: './matriz-k.component.html',
  styleUrl: './matriz-k.component.scss',
})
export class MatrizKComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly resumo = this.lifeTable.kSummaryStats;
  protected readonly totalTalhoes = computed(() => this.lifeTable.talhoes().length);
  protected readonly excluidos = computed(() => this.lifeTable.meanLifeTable().talhoesExcluidos);

  /** Mortalidade total (%) de cada talhão válido, na ordem da matriz. */
  protected readonly mortalidades = computed(() => {
    const porNumero = new Map(this.lifeTable.plotLifeTables().map((t) => [t.numero, t.mortalidadeTotal]));
    return this.resumo().talhoes.map((t) => porNumero.get(t.numero) ?? 0);
  });

  /** Estágio de maior k̄ médio (maior contribuição para Ktotal). */
  protected readonly estagioMaiorMedia = computed(() =>
    this.resumo().estagios.reduce<{ label: string; codigo: string; media: number; pctK: number } | null>(
      (maior, e) => (e.media > 0 && (maior === null || e.media > maior.media) ? e : maior),
      null,
    ),
  );

  /** Barras de participação (% de Ktotal) para o gráfico de composição. */
  protected readonly composicao = computed(() =>
    this.resumo().estagios.map((e, i) => ({ codigo: e.codigo, label: e.label, pct: Math.max(e.pctK, 0), valor: e.pctK, cor: corDaFase(i) })),
  );

  protected readonly coeficienteVariacaoK = computed(() => {
    const k = this.resumo().kTotal;
    return k.media > 0 ? (k.dp / k.media) * 100 : 0;
  });

  protected maiorDoTalhao(estagioMaiorK: string | null, codigo: string, valor: number): boolean {
    return estagioMaiorK === codigo && valor > 0;
  }
}
