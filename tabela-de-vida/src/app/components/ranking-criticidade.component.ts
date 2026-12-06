import { Component, computed, inject } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe, PctPipe } from '../formatacao';
import { ClasseCriticidade, RankedStage, RankingCriterion } from '../life-table.models';
import { ROTULOS_CRITERIO } from '../ranking.math';
import { dominioComMarcas, escalaLinear } from '../graficos.util';
import { ConferenciaBackendComponent } from './conferencia-backend.component';

interface CartaoCriterio {
  id: RankingCriterion;
  titulo: string;
  metrica: string;
  descricao: string;
}

/** Cartões do seletor de critério (RF018: CriteriaSelector). */
const CRITERIOS: CartaoCriterio[] = [
  {
    id: 'podoler',
    titulo: 'Podoler & Rogers + Varley & Gradwell',
    metrica: 'bi (p < 0,05) · r',
    descricao:
      'Prioriza estágios com regressão kx × K total estatisticamente significativa (p < 0,05) e, entre eles, a maior inclinação b. ' +
      'O estágio com maior b significativo é o fator-chave que mais dita a variação de K total entre talhões; empates são decididos pelo r de Varley & Gradwell (1960).',
  },
  {
    id: 'mi',
    titulo: 'Mortalidade Indispensável',
    metrica: '% MIx',
    descricao:
      'Ordena pela mortalidade indispensável (Pereira et al., 2018): fração da coorte inicial que deixaria de morrer se os fatores ' +
      'de mortalidade da fase fossem eliminados, mantidas as demais. MIx = L̄final · 100qx / (100 − 100qx).',
  },
  {
    id: 'potencial',
    titulo: 'Potencial de Aumento Populacional',
    metrica: '1/Sx · 100qx',
    descricao:
      'Mede quantas vezes a população adulta final cresceria se a mortalidade daquele estágio fosse zerada: 1/Sx, ' +
      'ou aumento de (1/Sx − 1)·100%. Indica onde a perda do controle natural traria o maior risco de surto.',
  },
  {
    id: 'r2',
    titulo: 'Coeficiente de Determinação',
    metrica: 'R² · F (ANOVA)',
    descricao:
      'Ordena pelo R² da regressão kx = a + b·K total (empate pelo F da ANOVA): proporção da variação da mortalidade da fase ' +
      'explicada por K total. Fases com R² alto são bons indicadores para o monitoramento.',
  },
];

/** Área do gráfico comparativo de inclinações com IC 95% (forest plot). */
const IC = { largura: 900, linha: 38, esq: 150, dir: 120, topo: 14, base: 40 };

/**
 * Aba 7 (RankingCriticidadeComponent)
 *  - RF017: pódio visual (1º, 2º, 3º) com índice relativo de criticidade (0..100%) e tabela hierárquica completa
 *    (posição, fase, score, bi, r, R², MIx, 100qx) com justificativa agronômica.
 *  - RF018: alternância reativa entre 4 critérios (Podoler & Rogers, MIx, 1/Sx, R²). selectCriterion() atualiza o
 *    sinal selectedCriterion e rankedStages() é recalculado via computed().
 */
@Component({
  selector: 'app-ranking-criticidade',
  imports: [NumPipe, PctPipe, ConferenciaBackendComponent],
  templateUrl: './ranking-criticidade.component.html',
  styleUrl: './ranking-criticidade.component.scss',
})
export class RankingCriticidadeComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly criterios = CRITERIOS;
  protected readonly IC = IC;
  protected readonly selectedCriterion = this.lifeTable.selectedCriterion;
  protected readonly ranking = this.lifeTable.criticalityRanking;
  protected readonly rankedStages = computed(() => this.ranking().estagios);
  protected readonly podio = computed(() => this.rankedStages().slice(0, 3));
  protected readonly demais = computed(() => this.rankedStages().slice(3));
  protected readonly n = computed(() => this.ranking().n);
  protected readonly criterioAtivo = computed(() => CRITERIOS.find((c) => c.id === this.selectedCriterion()) ?? CRITERIOS[0]);
  protected readonly rotuloCriterio = computed(() => ROTULOS_CRITERIO[this.selectedCriterion()]);
  protected readonly somaB = computed(() => this.lifeTable.criticalStageAnalysis().somaB);

  /** RF018: troca o critério de ordenação (pódio, scores, tabela e recomendação recalculam). */
  selectCriterion(criterio: RankingCriterion): void {
    this.selectedCriterion.set(criterio);
  }

  /** Comparativo visual de bi com IC 95%, na ordem do ranking ativo. */
  protected readonly graficoIC = computed(() => {
    const estagios = this.rankedStages();
    const extremos = estagios.flatMap((e) => [e.ic95b[0], e.ic95b[1], e.b]).filter(Number.isFinite);
    const { min, max, marcas } = dominioComMarcas(Math.min(0, ...extremos), Math.max(0, ...extremos), 6);
    const sx = escalaLinear(min, max, IC.esq, IC.largura - IC.dir);
    const altura = IC.topo + estagios.length * IC.linha + IC.base;
    return {
      altura,
      zero: sx(0),
      eixoY: IC.topo + estagios.length * IC.linha,
      marcas: marcas.map((v) => ({ valor: v, pos: sx(v) })),
      linhas: estagios.map((e, i) => ({
        ...e,
        y: IC.topo + i * IC.linha + IC.linha / 2,
        x: sx(e.b),
        x1: sx(e.ic95b[0]),
        x2: sx(e.ic95b[1]),
      })),
    };
  });

  protected rotulo(e: { label: string; codigo: string }): string {
    return e.label.includes(`(${e.codigo})`) ? e.label : `${e.label} (${e.codigo})`;
  }

  protected ordinal(posicao: number): string {
    return `${posicao}º`;
  }

  protected descricaoClasse(classe: ClasseCriticidade): string {
    switch (classe) {
      case 'chave':
        return 'Estágio crítico principal (fator-chave)';
      case 'secundario':
        return 'Fator secundário significativo';
      default:
        return 'Mortalidade estável (ns)';
    }
  }

  /** Valor do critério ativo, formatado para o cartão do pódio. */
  protected valorCriterio(e: RankedStage): string {
    const f = (v: number, casas: number) => (Number.isFinite(v) ? v.toFixed(casas) : '–');
    switch (this.selectedCriterion()) {
      case 'podoler':
        return `b = ${f(e.b, 3)}`;
      case 'mi':
        return `MI = ${f(e.miPct, 2)}%`;
      case 'potencial':
        return e.potencial === null ? '1/Sx = –' : `1/Sx = ${f(e.potencial, 3)}`;
      case 'r2':
        return `R² = ${f(e.r2, 3)}`;
    }
  }
}
