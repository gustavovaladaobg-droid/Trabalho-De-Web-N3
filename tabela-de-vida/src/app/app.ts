import { Component, HostListener, computed, inject } from '@angular/core';
import { LifeTableService } from './life-table.service';
import { SelecaoContextService } from './selecao-context.service';
import { NotificacaoService } from './notificacao.service';
import { AbaId } from './life-table.models';
import { TelaInicialSelecaoComponent } from './components/tela-inicial-selecao.component';
import { CenariosAnaliticosComponent } from './components/cenarios-analiticos.component';
import { ColetaDadosComponent } from './components/coleta-dados.component';
import { ImportarModalComponent } from './components/importar-modal.component';
import { TabelaVidaComponent } from './components/tabela-vida.component';
import { TabelaMediaComponent } from './components/tabela-media.component';
import { MatrizKComponent } from './components/matriz-k.component';
import { CorrelacaoRegressaoComponent } from './components/correlacao-regressao.component';
import { GraficosEstagioCriticoComponent } from './components/graficos-estagio-critico.component';
import { RankingCriticidadeComponent } from './components/ranking-criticidade.component';

interface EtapaNavegacao {
  id: AbaId;
  titulo: string;
  subtitulo: string;
  cabecalho: string;
}

/** Shell da SPA: barra lateral, cabeçalho, faixa de notificações e abas 0 a 7. */
@Component({
  selector: 'app-root',
  imports: [
    TelaInicialSelecaoComponent,
    CenariosAnaliticosComponent,
    ColetaDadosComponent,
    ImportarModalComponent,
    TabelaVidaComponent,
    TabelaMediaComponent,
    MatrizKComponent,
    CorrelacaoRegressaoComponent,
    GraficosEstagioCriticoComponent,
    RankingCriticidadeComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly lifeTable = inject(LifeTableService);
  protected readonly selecao = inject(SelecaoContextService);
  protected readonly notificacao = inject(NotificacaoService);

  protected readonly central: EtapaNavegacao = {
    id: 0,
    titulo: 'Central de Cenários',
    subtitulo: 'Marchas analíticas',
    cabecalho: '0. Central de Cenários & Marchas Analíticas dos Agrônomos',
  };

  protected readonly etapas: EtapaNavegacao[] = [
    { id: 1, titulo: 'Coleta & Amostras', subtitulo: 'Entrada de dados brutos', cabecalho: '1. Coleta de Amostras (Entrada de Dados)' },
    { id: 2, titulo: 'Tabela de Vida', subtitulo: 'Por talhão (lx, dx, 100qx, k)', cabecalho: '2. Tabela de Vida Ecológica por Talhão' },
    { id: 3, titulo: 'Tabela Média & MI', subtitulo: 'Média ± EP & Indispensável', cabecalho: '3. Tabela de Vida Média & Mortalidade Indispensável' },
    { id: 4, titulo: 'Matriz de k & K total', subtitulo: 'Média, DP e erro padrão', cabecalho: '4. Matriz de Valores de k e K total' },
    { id: 5, titulo: 'Correlação & Regressão', subtitulo: 'Pearson & ANOVA', cabecalho: '5. Correlação de Pearson & ANOVA de Regressão' },
    { id: 6, titulo: 'Gráficos & Estágio Crítico', subtitulo: 'Inclinações bi e dispersão', cabecalho: '6. Determinação do Estágio Crítico & Gráficos' },
    { id: 7, titulo: 'Ranking de Criticidade', subtitulo: 'Pódio & 4 critérios', cabecalho: '7. Ranking de Criticidade dos Estágios' },
  ];

  protected readonly cenario = this.lifeTable.cenarioAtivo;
  protected readonly aba = this.lifeTable.abaAtiva;
  protected readonly totalCenarios = computed(() => this.lifeTable.cenarios().length);
  protected readonly tituloAba = computed(
    () => [this.central, ...this.etapas].find((e) => e.id === this.aba())?.cabecalho ?? this.central.cabecalho,
  );
  protected readonly estagioCritico = computed(() => this.lifeTable.criticalStageAnalysis().critico);
  protected readonly salvando = computed(() => this.lifeTable.operacoesPendentes() > 0);

  constructor() {
    void this.selecao.carregarCatalogos();
    void this.iniciar();
  }

  private async iniciar(): Promise<void> {
    await this.lifeTable.carregarCenariosDoBackend();
    if (!this.lifeTable.falhaConexao() && this.lifeTable.cenarios().length === 0) {
      this.selecao.abrirAssistente(1);
    }
  }

  protected irPara(aba: AbaId): void {
    if (aba !== 0 && !this.cenario()) return;
    this.lifeTable.irParaAba(aba);
  }

  protected novoCenario(): void {
    this.selecao.abrirAssistente(1);
  }

  protected abrirImportar(): void {
    if (this.cenario()) this.lifeTable.importarAberto.set(true);
  }

  protected async restaurarPadrao(): Promise<void> {
    const ok = window.confirm(
      'Restaurar a carga padrão reaplica o script.sql no PostgreSQL e descarta todos os cenários criados ou editados. Deseja continuar?',
    );
    if (ok) {
      await this.lifeTable.restaurarPadrao();
      await this.selecao.carregarCatalogos(true);
    }
  }

  protected async tentarNovamente(): Promise<void> {
    await this.selecao.carregarCatalogos(true);
    await this.iniciar();
  }

  @HostListener('document:keydown.escape')
  protected fecharModais(): void {
    if (this.lifeTable.importarAberto()) {
      this.lifeTable.importarAberto.set(false);
    } else if (this.selecao.assistenteAberto() && this.lifeTable.cenarios().length > 0) {
      this.selecao.fecharAssistente();
    }
  }
}
