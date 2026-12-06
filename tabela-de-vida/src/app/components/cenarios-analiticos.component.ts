import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LifeTableService } from '../life-table.service';
import { SelecaoContextService } from '../selecao-context.service';
import { AbaId, CenarioAnalitico } from '../life-table.models';
import { DataHoraPipe, NumPipe, PctPipe, normalizarBusca, paraInputDataHora } from '../formatacao';

interface FormEdicao {
  nome: string;
  usuarioNome: string;
  criadoEm: string;
  observacoes: string;
}

/**
 * RF004 e RF005: Central de Cenários com acordeões de linha única, busca textual,
 * edição inline de metadados, duplicação transacional, exclusão e "Abrir Coleta".
 */
@Component({
  selector: 'app-cenarios-analiticos',
  imports: [FormsModule, NumPipe, PctPipe, DataHoraPipe],
  templateUrl: './cenarios-analiticos.component.html',
  styleUrl: './cenarios-analiticos.component.scss',
})
export class CenariosAnaliticosComponent {
  protected readonly lifeTable = inject(LifeTableService);
  protected readonly selecao = inject(SelecaoContextService);

  protected readonly busca = signal('');
  protected readonly expandidos = signal<ReadonlySet<string>>(new Set());
  protected readonly editandoId = signal<string | null>(null);
  protected readonly ocupadoId = signal<string | null>(null);
  protected readonly form = signal<FormEdicao>({ nome: '', usuarioNome: '', criadoEm: '', observacoes: '' });

  protected readonly etapas: Array<{ id: AbaId; rotulo: string }> = [
    { id: 1, rotulo: '1. Coleta & Amostras' },
    { id: 2, rotulo: '2. Tabela de Vida' },
    { id: 3, rotulo: '3. Tabela Média & MI' },
    { id: 4, rotulo: '4. Matriz de k' },
    { id: 5, rotulo: '5. Correlação & ANOVA' },
    { id: 6, rotulo: '6. Gráficos & Estágio Crítico' },
    { id: 7, rotulo: '7. Ranking de Criticidade' },
  ];

  protected readonly cenarios = this.lifeTable.cenarios;
  protected readonly resumos = this.lifeTable.resumosLocais;
  protected readonly podeExcluir = computed(() => this.cenarios().length > 1);

  protected readonly cenariosFiltrados = computed(() => {
    const termo = normalizarBusca(this.busca());
    const lista = this.cenarios();
    if (!termo) return lista;
    return lista.filter((c) =>
      [c.nome, c.usuarioNome, c.culturaNome, c.culturaNomeCientifico, c.pragaNomeComum, c.pragaNomeCientifico, c.observacoes, c.areaExperimentalNome]
        .map(normalizarBusca)
        .some((campo) => campo.includes(termo)),
    );
  });

  protected isExpanded(id: string): boolean {
    return this.expandidos().has(id);
  }

  protected alternar(id: string): void {
    const proximo = new Set(this.expandidos());
    if (proximo.has(id)) proximo.delete(id);
    else proximo.add(id);
    this.expandidos.set(proximo);
  }

  protected expandirTodos(): void {
    this.expandidos.set(new Set(this.cenariosFiltrados().map((c) => c.id)));
  }

  protected recolherTodos(): void {
    this.expandidos.set(new Set());
    this.editandoId.set(null);
  }

  protected novoCenario(): void {
    this.selecao.abrirAssistente(1);
  }

  protected abrirColeta(cenario: CenarioAnalitico, aba: AbaId = 1, evento?: Event): void {
    evento?.stopPropagation();
    void this.lifeTable.abrirColeta(cenario.id, aba);
  }

  protected iniciarEdicao(cenario: CenarioAnalitico): void {
    this.form.set({
      nome: cenario.nome,
      usuarioNome: cenario.usuarioNome,
      criadoEm: paraInputDataHora(cenario.criadoEm),
      observacoes: cenario.observacoes ?? '',
    });
    this.editandoId.set(cenario.id);
  }

  protected atualizarCampo(campo: keyof FormEdicao, valor: string): void {
    this.form.update((f) => ({ ...f, [campo]: valor }));
  }

  protected formValido(): boolean {
    const f = this.form();
    return f.nome.trim().length > 0 && f.usuarioNome.trim().length > 0 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(f.criadoEm);
  }

  protected async salvarEdicao(cenario: CenarioAnalitico): Promise<void> {
    if (!this.formValido()) return;
    const f = this.form();
    this.ocupadoId.set(cenario.id);
    const ok = await this.lifeTable.atualizarMetadadosCenario(cenario.id, {
      nome: f.nome.trim(),
      usuarioNome: f.usuarioNome.trim(),
      criadoEm: f.criadoEm,
      observacoes: f.observacoes.trim() || null,
    });
    this.ocupadoId.set(null);
    if (ok) this.editandoId.set(null);
  }

  protected async duplicar(cenario: CenarioAnalitico): Promise<void> {
    this.ocupadoId.set(cenario.id);
    const copia = await this.lifeTable.duplicarCenario(cenario.id);
    this.ocupadoId.set(null);
    if (copia) {
      this.expandidos.update((s) => new Set([...s, copia.id]));
    }
  }

  protected async remover(cenario: CenarioAnalitico): Promise<void> {
    if (!this.podeExcluir()) return;
    const confirmado = window.confirm(
      `Excluir o cenário "${cenario.nome}"?\n\nTalhões, amostras georreferenciadas e contagens serão removidos do PostgreSQL (ON DELETE CASCADE).`,
    );
    if (!confirmado) return;
    this.ocupadoId.set(cenario.id);
    await this.lifeTable.excluirCenario(cenario.id);
    this.ocupadoId.set(null);
  }

  /** Prévia por cenário: Lx (vivos no início da fase) de cada talhão e fase. */
  protected readonly previas = computed(() => {
    const mapa = new Map<string, { talhoes: number[]; linhas: Array<{ codigo: string; label: string; valores: number[] }> }>();
    for (const cenario of this.cenarios()) {
      const tabelas = this.resumos().get(cenario.id)?.tabelas ?? [];
      const fases = [...cenario.fases].sort((a, b) => a.ordem - b.ordem);
      mapa.set(cenario.id, {
        talhoes: tabelas.map((t) => t.numero),
        linhas: fases.map((fase, i) => ({ codigo: fase.codigo, label: fase.label, valores: tabelas.map((t) => t.rows[i]?.Lx ?? 0) })),
      });
    }
    return mapa;
  });
}
