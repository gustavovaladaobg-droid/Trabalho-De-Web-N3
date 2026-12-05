import { Component, computed, inject, signal } from '@angular/core';
import { LifeTableService } from '../life-table.service';
import { NumPipe } from '../formatacao';
import { Significancia } from '../life-table.models';
import { COR_K_TOTAL, corDaFase, dominioComMarcas, escalaLinear, pontosPolyline } from '../graficos.util';
import { ConferenciaBackendComponent } from './conferencia-backend.component';

interface Marca {
  valor: number;
  pos: number;
}

interface PontoDispersao {
  talhao: number;
  x: number;
  y: number;
  kTotal: number;
  kx: number;
}

interface GraficoDispersao {
  codigo: string;
  label: string;
  cor: string;
  a: number;
  b: number;
  r: number;
  r2: number;
  p: number;
  significancia: Significancia;
  critico: boolean;
  pontos: PontoDispersao[];
  reta: { x1: number; y1: number; x2: number; y2: number };
  marcasX: Marca[];
  marcasY: Marca[];
  zeroY: number | null;
}

/** Área de plotagem dos gráficos de dispersão individuais (RF016). */
const DISP = { largura: 380, altura: 270, esq: 48, dir: 14, topo: 16, base: 40 };
/** Área de plotagem do gráfico de flutuação e do gráfico combinado (RF015). */
const FLUT = { largura: 900, altura: 340, esq: 56, dir: 24, topo: 18, base: 44 };

/**
 * Aba 6 (GraficosEstagioCriticoComponent)
 *  - RF015 (Parte A): banner do estágio crítico (Podoler & Rogers), barras das inclinações bi
 *    (Σbi = 1) e gráfico SVG da flutuação espacial de kx e Ktotal (Varley & Gradwell, 1960).
 *  - RF016 (Parte B): grade de gráficos SVG de dispersão (Ktotal, kx) com a reta k̂x = a + b·Ktotal
 *    para todos os estágios imaturos e tabela comparativa.
 */
@Component({
  selector: 'app-graficos-estagio-critico',
  imports: [NumPipe, ConferenciaBackendComponent],
  templateUrl: './graficos-estagio-critico.component.html',
  styleUrl: './graficos-estagio-critico.component.scss',
})
export class GraficosEstagioCriticoComponent {
  protected readonly lifeTable = inject(LifeTableService);

  protected readonly DISP = DISP;
  protected readonly FLUT = FLUT;
  protected readonly corK = COR_K_TOTAL;

  protected readonly analise = this.lifeTable.criticalStageAnalysis;
  protected readonly criticalStage = computed(() => this.analise().critico);
  protected readonly regressoes = this.lifeTable.anovaResults;
  protected readonly flutuacao = this.lifeTable.fluctuationSeries;
  protected readonly n = computed(() => this.analise().n);

  /** Séries ocultas no gráfico de flutuação (clique na legenda). */
  protected readonly ocultas = signal<ReadonlySet<string>>(new Set());

  /** Estágios com cor fixa, inclinação e diagnóstico (base de todos os gráficos). */
  protected readonly criticalStages = computed(() => {
    const critico = this.criticalStage()?.codigo;
    return this.analise().estagios.map((e, i) => ({ ...e, cor: corDaFase(i), critico: e.codigo === critico }));
  });

  // -------------------------------------------------------------------------------------
  // SlopeBarsChart: inclinações bi de Podoler & Rogers
  // -------------------------------------------------------------------------------------

  protected readonly barrasInclinacao = computed(() => {
    const estagios = this.criticalStages();
    const minimo = Math.min(0, ...estagios.map((e) => e.b));
    const maximo = Math.max(0, ...estagios.map((e) => e.b));
    const amplitude = maximo - minimo || 1;
    const zero = ((0 - minimo) / amplitude) * 100;
    return {
      zero,
      barras: estagios.map((e) => {
        const largura = (Math.abs(e.b) / amplitude) * 100;
        return { ...e, inicio: e.b >= 0 ? zero : zero - largura, largura: Math.max(largura, e.b === 0 ? 0 : 0.6) };
      }),
    };
  });

  // -------------------------------------------------------------------------------------
  // VarleySvgChart: flutuação de kx e Ktotal ao longo dos talhões
  // -------------------------------------------------------------------------------------

  protected readonly graficoFlutuacao = computed(() => {
    const f = this.flutuacao();
    const estagios = this.criticalStages();
    const ocultas = this.ocultas();
    const todos = [...f.kTotal, ...f.series.flatMap((s) => s.valores)];
    const dom = dominioComMarcas(Math.min(0, ...todos), Math.max(0.1, ...todos));
    const x0 = FLUT.esq;
    const x1 = FLUT.largura - FLUT.dir;
    const y0 = FLUT.altura - FLUT.base;
    const y1 = FLUT.topo;
    const passo = f.talhoes.length > 1 ? (x1 - x0) / (f.talhoes.length - 1) : 0;
    const xs = f.talhoes.map((_, i) => (f.talhoes.length > 1 ? x0 + i * passo : (x0 + x1) / 2));
    const sy = escalaLinear(dom.min, dom.max, y0, y1);

    const series = f.series.map((s, i) => {
      const ys = s.valores.map(sy);
      return {
        codigo: s.codigo,
        label: s.label,
        r: s.r,
        cor: estagios[i]?.cor ?? corDaFase(i),
        critico: estagios[i]?.critico ?? false,
        visivel: !ocultas.has(s.codigo),
        pontos: pontosPolyline(xs, ys),
        marcadores: xs.map((x, j) => ({ x, y: ys[j], valor: s.valores[j], talhao: f.talhoes[j] })),
      };
    });
    const ysK = f.kTotal.map(sy);
    return {
      x0,
      x1,
      y0,
      y1,
      marcasY: dom.marcas.map((v) => ({ valor: v, pos: sy(v) })),
      marcasX: f.talhoes.map((t, i) => ({ valor: t, pos: xs[i] })),
      zeroY: sy(0),
      kTotal: {
        visivel: !ocultas.has('K'),
        pontos: pontosPolyline(xs, ysK),
        marcadores: xs.map((x, j) => ({ x, y: ysK[j], valor: f.kTotal[j], talhao: f.talhoes[j] })),
      },
      series,
    };
  });

  // -------------------------------------------------------------------------------------
  // Gráfico combinado: todas as retas kx = a + b·Ktotal num mesmo plano
  // -------------------------------------------------------------------------------------

  protected readonly graficoCombinado = computed(() => {
    const f = this.flutuacao();
    const estagios = this.criticalStages();
    const todosY = f.series.flatMap((s) => s.valores);
    const domX = dominioComMarcas(Math.min(...f.kTotal), Math.max(...f.kTotal), 6);
    const domY = dominioComMarcas(Math.min(0, ...todosY), Math.max(0.05, ...todosY));
    const sx = escalaLinear(domX.min, domX.max, FLUT.esq, FLUT.largura - FLUT.dir);
    const sy = escalaLinear(domY.min, domY.max, FLUT.altura - FLUT.base, FLUT.topo);
    return {
      marcasX: domX.marcas.map((v) => ({ valor: v, pos: sx(v) })),
      marcasY: domY.marcas.map((v) => ({ valor: v, pos: sy(v) })),
      zeroY: domY.min <= 0 && domY.max >= 0 ? sy(0) : null,
      estagios: estagios.map((e, i) => ({
        codigo: e.codigo,
        cor: e.cor,
        critico: e.critico,
        pontos: f.kTotal.map((k, j) => ({ x: sx(k), y: sy(f.series[i]?.valores[j] ?? 0) })),
        reta: { x1: sx(domX.min), y1: sy(e.a + e.b * domX.min), x2: sx(domX.max), y2: sy(e.a + e.b * domX.max) },
      })),
    };
  });

  // -------------------------------------------------------------------------------------
  // ScatterGrid: um gráfico SVG de dispersão por estágio imaturo (RF016)
  // -------------------------------------------------------------------------------------

  protected readonly scatterPlots = computed<GraficoDispersao[]>(() => {
    const f = this.flutuacao();
    const estagios = this.criticalStages();
    const x0 = DISP.esq;
    const x1 = DISP.largura - DISP.dir;
    const y0 = DISP.altura - DISP.base;
    const y1 = DISP.topo;
    const domX = dominioComMarcas(Math.min(...f.kTotal), Math.max(...f.kTotal), 4);
    const sx = escalaLinear(domX.min, domX.max, x0, x1);

    return estagios.map((e, i) => {
      const ys = f.series[i]?.valores ?? [];
      const ajustados = [domX.min, domX.max].map((x) => e.a + e.b * x);
      const domY = dominioComMarcas(Math.min(0, ...ys, ...ajustados), Math.max(0.01, ...ys, ...ajustados), 4);
      const sy = escalaLinear(domY.min, domY.max, y0, y1);
      return {
        codigo: e.codigo,
        label: e.label,
        cor: e.cor,
        a: e.a,
        b: e.b,
        r: e.r,
        r2: e.r2,
        p: e.p,
        significancia: e.significancia,
        critico: e.critico,
        pontos: f.kTotal.map((k, j) => ({ talhao: f.talhoes[j], x: sx(k), y: sy(ys[j] ?? 0), kTotal: k, kx: ys[j] ?? 0 })),
        reta: { x1: sx(domX.min), y1: sy(ajustados[0]), x2: sx(domX.max), y2: sy(ajustados[1]) },
        marcasX: domX.marcas.map((v) => ({ valor: v, pos: sx(v) })),
        marcasY: domY.marcas.map((v) => ({ valor: v, pos: sy(v) })),
        zeroY: domY.min < 0 && domY.max > 0 ? sy(0) : null,
      };
    });
  });

  protected alternarSerie(codigo: string): void {
    this.ocultas.update((atual) => {
      const novo = new Set(atual);
      if (novo.has(codigo)) novo.delete(codigo);
      else novo.add(codigo);
      return novo;
    });
  }

  protected mostrarTodas(): void {
    this.ocultas.set(new Set());
  }

  protected somenteCritico(): void {
    const critico = this.criticalStage()?.codigo;
    this.ocultas.set(new Set(this.flutuacao().series.map((s) => s.codigo).filter((c) => c !== critico)));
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

  protected rotuloEixo(valor: number, casas = 2): string {
    return valor.toFixed(casas);
  }
}
