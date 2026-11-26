import { Component, inject, input } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe } from '../formatacao';

/** Selo que compara o cálculo reativo do frontend com o LifeTableMathEngine (POST /api/analise/calcular). */
@Component({
  selector: 'app-conferencia-backend',
  imports: [NumPipe],
  template: `
    @let c = lifeTable.conferenciaBackend();
    @switch (c.estado) {
      @case ('confere') {
        <span class="check-chip ok" [title]="'Resposta do backend em ' + (c.tempoMs | num: 2) + ' ms'">
          <span class="dot"></span>
          Conferido com o LifeTableMathEngine do backend · {{ rotulo() }} = {{ valor() | num }}
        </span>
      }
      @case ('diverge') {
        <span class="check-chip erro"><span class="dot"></span>Divergência entre o cálculo do navegador e o do backend</span>
      }
      @case ('indisponivel') {
        <span class="check-chip erro"><span class="dot"></span>POST /api/analise/calcular indisponível</span>
      }
      @default {
        <span class="check-chip wait"><span class="dot"></span>Conferindo com o backend…</span>
      }
    }
  `,
})
export class ConferenciaBackendComponent {
  protected readonly lifeTable = inject(LifeTableService);
  readonly rotulo = input('K total');
  readonly valor = input<number | null | undefined>(null);
}
