import { Component, computed, inject } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe, PctPipe } from '../formatacao';
import { ConferenciaBackendComponent } from './conferencia-backend.component';

/**
 * RF010: Tabela de Vida Ecológica por talhão (Lx, dx, lx, 100qx, 100rx, Sx, kx), tabela
 * padronizada para 1.000 ovos, alternância da convenção de 100rx e memorial de fórmulas.
 */
@Component({
  selector: 'app-tabela-vida',
  imports: [NumPipe, PctPipe, ConferenciaBackendComponent],
  templateUrl: './tabela-vida.component.html',
  styleUrl: './tabela-vida.component.scss',
})
export class TabelaVidaComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly talhoes = this.lifeTable.talhoes;
  protected readonly indice = this.lifeTable.indiceTalhao;
  protected readonly tabela = this.lifeTable.tabelaTalhaoSelecionado;
  protected readonly planilha = this.lifeTable.useSpreadsheet100rx;

  protected readonly maiorQ = computed(() => Math.max(0, ...(this.tabela()?.rows ?? []).map((r) => r.q100 ?? 0)));
  protected readonly referenciaTalhao1 = computed(() => this.lifeTable.plotLifeTables()[0]?.L0 ?? 0);

  protected larguraBarra(q: number | null): number {
    const maior = this.maiorQ();
    return q && maior > 0 ? Math.max(2, (q / maior) * 100) : 0;
  }

  protected selecionar(indice: number): void {
    this.lifeTable.selecionarTalhao(indice);
  }

  protected definirModo(planilha: boolean): void {
    this.lifeTable.setUseSpreadsheet100rx(planilha);
  }
}
