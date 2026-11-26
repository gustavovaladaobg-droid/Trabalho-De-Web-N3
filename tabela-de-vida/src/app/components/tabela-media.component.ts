import { Component, computed, inject } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe, PctPipe } from '../formatacao';
import { ConferenciaBackendComponent } from './conferencia-backend.component';

/**
 * RF011: Tabela de Vida Média dos n talhões (padronizada para 1.000 ovos) com média ± erro padrão,
 * desvio padrão, indicadores médios e Mortalidade Indispensável (MIx e %MIx).
 */
@Component({
  selector: 'app-tabela-media',
  imports: [NumPipe, PctPipe, ConferenciaBackendComponent],
  templateUrl: './tabela-media.component.html',
  styleUrl: './tabela-media.component.scss',
})
export class TabelaMediaComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly media = this.lifeTable.meanLifeTable;
  protected readonly critico = computed(() => this.lifeTable.criticalStageAnalysis().critico);
  protected readonly totalTalhoes = computed(() => this.lifeTable.talhoes().length);
  protected readonly lFinal = computed(() => {
    const rows = this.media().rows;
    return rows.length > 0 ? rows[rows.length - 1].lxMedia : 0;
  });
  protected readonly maiorMi = computed(() => Math.max(0, ...this.media().rows.map((r) => r.miPct ?? 0)));

  protected larguraMi(pct: number | null): number {
    const maior = this.maiorMi();
    return pct && maior > 0 ? Math.max(3, (pct / maior) * 100) : 0;
  }
}
