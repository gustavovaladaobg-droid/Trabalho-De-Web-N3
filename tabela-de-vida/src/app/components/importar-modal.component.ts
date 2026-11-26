import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LifeTableService, ModoImportacao } from '../life-table.service';
import { gerarExemploTSV, parseTSV } from '../tsv-import.parser';

/**
 * RF009: importação de matrizes de contagem coladas do Excel / LibreOffice Calc / Google Sheets
 * (TAB, ponto e vírgula ou espaços), em 3 modos: substituir, acrescentar ou 1 talhão.
 */
@Component({
  selector: 'app-importar-modal',
  imports: [FormsModule],
  templateUrl: './importar-modal.component.html',
  styleUrl: './importar-modal.component.scss',
})
export class ImportarModalComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly cenario = this.lifeTable.cenarioAtivo;
  protected readonly texto = signal('');
  protected readonly modo = signal<ModoImportacao>('replace');
  protected readonly talhaoAlvo = signal<number>(this.lifeTable.talhaoSelecionado()?.numero ?? 1);
  protected readonly importando = signal(false);
  protected readonly codigosFases = computed(() => (this.cenario()?.fases ?? []).map((f) => f.codigo).join(', '));

  protected readonly resultado = computed(() => {
    const c = this.cenario();
    if (!c || !this.texto().trim()) return null;
    return parseTSV(this.texto(), c.fases, c.numAmostrasPorTalhao);
  });

  protected readonly resumo = computed(() => {
    const r = this.resultado();
    if (!r || r.blocos.length === 0) return null;
    const fases = new Set<string>();
    r.blocos.forEach((b) => Object.keys(b.contagens).forEach((f) => fases.add(f)));
    const ordem = (this.cenario()?.fases ?? []).map((f) => f.codigo);
    return {
      blocos: r.blocos.length,
      amostras: Math.max(...r.blocos.map((b) => b.numAmostras)),
      fases: ordem.filter((f) => fases.has(f)),
      fasesAusentes: ordem.filter((f) => !fases.has(f)),
      individuos: r.blocos.reduce((acc, b) => acc + Object.values(b.contagens).flat().reduce((s, v) => s + v, 0), 0),
    };
  });

  protected readonly podeImportar = computed(() => {
    const r = this.resumo();
    if (!r || this.importando()) return false;
    return this.modo() !== 'replace' || r.blocos >= 2;
  });

  protected preencherExemplo(): void {
    const c = this.cenario();
    if (!c) return;
    this.texto.set(gerarExemploTSV(c.fases, c.numAmostrasPorTalhao, 3));
  }

  protected fechar(): void {
    this.lifeTable.importarAberto.set(false);
  }

  protected async importar(): Promise<void> {
    const r = this.resultado();
    const c = this.cenario();
    if (!r || !c || !this.podeImportar()) return;
    const modo = this.modo();
    if (modo === 'replace') {
      const ok = window.confirm(
        `Substituir os ${c.talhoes.length} talhões atuais por ${r.blocos.length} talhões importados? As contagens atuais serão sobrescritas no banco.`,
      );
      if (!ok) return;
    }
    this.importando.set(true);
    const sucesso = await this.lifeTable.importFromTSV(r.blocos, modo, modo === 'single' ? this.talhaoAlvo() : undefined);
    this.importando.set(false);
    if (sucesso) {
      if (modo === 'append') this.lifeTable.selecionarTalhao(c.talhoes.length);
      if (modo === 'single') {
        const indice = this.lifeTable.talhoes().findIndex((t) => t.numero === this.talhaoAlvo());
        if (indice >= 0) this.lifeTable.selecionarTalhao(indice);
      }
      this.lifeTable.irParaAba(1);
      this.fechar();
    }
  }
}
