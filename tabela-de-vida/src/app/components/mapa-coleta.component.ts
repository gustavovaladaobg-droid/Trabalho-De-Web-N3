import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { LifeTableService } from '../life-table.service';
import { SelecaoContextService } from '../selecao-context.service';
import { NotificacaoService } from '../notificacao.service';
import { UnirvExperimentalArea } from '../culturas-pragas.models';
import { PlotData, SamplePoint } from '../life-table.models';
import { NumPipe } from '../formatacao';

type Visao = 'talhao' | 'todos' | 'areas';
type AlvoClique = 'talhao' | 'amostra';
type Camada = 'satelite' | 'ruas';

const RAIO_AREA_METROS = 450;
const COR_ATIVA = '#e3a33b';

/**
 * RF007 e RF008: mapa Leaflet (WGS84) com as 4 áreas experimentais da UniRV, polígonos dos
 * talhões, marcadores numerados das amostras, realocação do talhão por clique no mapa e
 * ajuste fino das coordenadas GPS de cada amostra.
 */
@Component({
  selector: 'app-mapa-coleta',
  imports: [NumPipe],
  templateUrl: './mapa-coleta.component.html',
  styleUrl: './mapa-coleta.component.scss',
})
export class MapaColetaComponent implements OnDestroy {
  protected readonly lifeTable = inject(LifeTableService);
  protected readonly selecao = inject(SelecaoContextService);
  private readonly notificacao = inject(NotificacaoService);

  readonly amostraFoco = model(0);

  private readonly mapaRef = viewChild.required<ElementRef<HTMLDivElement>>('mapa');

  protected readonly modoClique = signal(true);
  protected readonly alvoClique = signal<AlvoClique>('talhao');
  protected readonly camada = signal<Camada>('satelite');
  protected readonly visao = signal<Visao>('talhao');
  protected readonly coordsAbertas = signal(false);
  protected readonly movendo = signal(false);
  private readonly mapaPronto = signal(false);

  protected readonly talhoes = this.lifeTable.talhoes;
  protected readonly talhao = this.lifeTable.talhaoSelecionado;
  protected readonly areas = this.selecao.areas;
  protected readonly qtdAmostras = computed(() => this.talhao()?.amostras.length ?? 0);
  protected readonly areaAtual = computed(() => this.selecao.area(this.talhao()?.areaExperimentalId));
  protected readonly talhoesPorArea = computed(() => {
    const contagem = new Map<string, number>();
    for (const t of this.talhoes()) {
      if (t.areaExperimentalId) contagem.set(t.areaExperimentalId, (contagem.get(t.areaExperimentalId) ?? 0) + 1);
    }
    return contagem;
  });

  private mapa: L.Map | null = null;
  private readonly camadasBase: Record<Camada, L.Layer[]> = { satelite: [], ruas: [] };
  private readonly grupoAreas = L.layerGroup();
  private readonly grupoTalhoes = L.layerGroup();
  private readonly grupoAmostras = L.layerGroup();
  private ultimoEnquadramento = '';

  constructor() {
    afterNextRender(() => this.criarMapa());

    // Redesenha áreas, talhões e amostras sempre que os dados mudam.
    effect(() => {
      if (!this.mapaPronto()) return;
      this.desenharAreas(this.areas());
      this.desenharTalhoes(this.talhoes(), this.lifeTable.indiceTalhao(), this.amostraFoco());
    });

    // Alterna Satélite / Mapa de Ruas.
    effect(() => {
      if (!this.mapaPronto() || !this.mapa) return;
      const atual = this.camada();
      const mapa = this.mapa;
      (['satelite', 'ruas'] as Camada[]).forEach((nome) =>
        this.camadasBase[nome].forEach((camada) => (nome === atual ? camada.addTo(mapa) : camada.remove())),
      );
    });

    // Enquadra o talhão ativo ao trocar de cenário ou de talhão.
    effect(() => {
      if (!this.mapaPronto()) return;
      const chave = `${this.lifeTable.cenarioAtivoId()}|${this.lifeTable.indiceTalhao()}`;
      untracked(() => {
        if (chave !== this.ultimoEnquadramento) {
          this.ultimoEnquadramento = chave;
          this.visao.set('talhao');
          this.enquadrar('talhao', false);
        }
      });
    });

    // Cursor em cruz quando o clique realoca o talhão.
    effect(() => {
      if (!this.mapaPronto()) return;
      this.mapaRef().nativeElement.classList.toggle('modo-clique', this.modoClique());
    });
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
    this.mapa = null;
  }

  // ------------------------------------------------------------------ ações da interface

  protected mudarVisao(visao: Visao): void {
    this.visao.set(visao);
    this.enquadrar(visao, true);
  }

  protected verArea(area: UnirvExperimentalArea): void {
    this.mapa?.flyTo([area.latitude, area.longitude], 16, { duration: 0.8 });
  }

  protected async alocarNaArea(area: UnirvExperimentalArea): Promise<void> {
    const t = this.talhao();
    if (!t) return;
    this.movendo.set(true);
    await this.lifeTable.movePlotToArea(t.numero, area.id, area.nomeCurto);
    this.movendo.set(false);
    this.enquadrar('talhao', true);
  }

  protected capturarGps(): void {
    if (!('geolocation' in navigator)) {
      this.notificacao.erro('Este navegador não oferece geolocalização.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (posicao) => void this.aplicarCoordenada(posicao.coords.latitude, posicao.coords.longitude, true),
      (erro) => this.notificacao.erro(`Não foi possível capturar o GPS: ${erro.message}`),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  protected focar(indice: number): void {
    this.amostraFoco.set(indice);
    const amostra = this.talhao()?.amostras.find((a) => a.indice === indice);
    if (amostra && this.mapa) {
      this.mapa.panTo([amostra.latitude, amostra.longitude]);
    }
  }

  protected salvarCoordenada(amostra: SamplePoint, campo: 'latitude' | 'longitude', evento: Event): void {
    const alvo = evento.target as HTMLInputElement;
    const valor = Number(alvo.value.replace(',', '.'));
    const limite = campo === 'latitude' ? 90 : 180;
    const t = this.talhao();
    if (!t || !Number.isFinite(valor) || Math.abs(valor) > limite) {
      alvo.value = amostra[campo].toFixed(6);
      this.notificacao.erro(`Coordenada inválida: ${campo} deve estar entre -${limite} e ${limite}.`);
      return;
    }
    const arredondado = Math.round(valor * 1e6) / 1e6;
    if (arredondado === amostra[campo]) return;
    const lat = campo === 'latitude' ? arredondado : amostra.latitude;
    const lng = campo === 'longitude' ? arredondado : amostra.longitude;
    void this.lifeTable.updateSampleCoordinates(t.numero, amostra.indice, lat, lng);
  }

  // ------------------------------------------------------------------ Leaflet

  private criarMapa(): void {
    const elemento = this.mapaRef().nativeElement;
    const area = this.areas()[0];
    this.mapa = L.map(elemento, {
      center: area ? [area.latitude, area.longitude] : [-17.7853, -50.9649],
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });

    this.camadasBase.satelite = [
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 17,
        maxZoom: 20,
        attribution: 'Imagens © Esri World Imagery',
      }),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 17,
        maxZoom: 20,
        opacity: 0.9,
      }),
    ];
    this.camadasBase.ruas = [
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxNativeZoom: 19,
        maxZoom: 20,
        attribution: '© OpenStreetMap',
      }),
    ];

    this.grupoAreas.addTo(this.mapa);
    this.grupoTalhoes.addTo(this.mapa);
    this.grupoAmostras.addTo(this.mapa);
    this.mapa.on('click', (evento: L.LeafletMouseEvent) => {
      if (this.modoClique()) void this.aplicarCoordenada(evento.latlng.lat, evento.latlng.lng, false);
    });
    this.mapaPronto.set(true);
    setTimeout(() => this.mapa?.invalidateSize(), 50);
  }

  /** Clique no mapa (ou GPS): move o talhão inteiro ou só a amostra em foco. */
  private async aplicarCoordenada(latitude: number, longitude: number, viaGps: boolean): Promise<void> {
    const t = this.talhao();
    if (!t || this.movendo()) return;
    const lat = Math.round(latitude * 1e6) / 1e6;
    const lng = Math.round(longitude * 1e6) / 1e6;
    this.movendo.set(true);
    if (this.alvoClique() === 'amostra') {
      await this.lifeTable.updateSampleCoordinates(t.numero, this.amostraFoco(), lat, lng);
      this.notificacao.sucesso(`Amostra ${this.amostraFoco() + 1} do ${t.nome} posicionada em ${lat.toFixed(6)}, ${lng.toFixed(6)}${viaGps ? ' (GPS do dispositivo)' : ''}.`);
    } else {
      await this.lifeTable.movePlotToCoordinates(t.numero, lat, lng);
      const area = this.selecao.area(this.lifeTable.talhaoSelecionado()?.areaExperimentalId);
      this.notificacao.sucesso(
        `${t.nome} realocado para ${lat.toFixed(6)}, ${lng.toFixed(6)}${viaGps ? ' (GPS do dispositivo)' : ''}. Área UniRV mais próxima: ${area?.nomeCurto ?? '–'}.`,
      );
    }
    this.movendo.set(false);
    if (viaGps) this.enquadrar('talhao', true);
  }

  private enquadrar(visao: Visao, animar: boolean): void {
    if (!this.mapa) return;
    let pontos: L.LatLngExpression[] = [];
    if (visao === 'talhao') {
      pontos = (this.talhao()?.amostras ?? []).map((a) => [a.latitude, a.longitude] as L.LatLngTuple);
    } else if (visao === 'todos') {
      pontos = this.talhoes().flatMap((t) => t.amostras.map((a) => [a.latitude, a.longitude] as L.LatLngTuple));
    } else {
      const graus = RAIO_AREA_METROS / 111320;
      pontos = this.areas().flatMap((a) => [
        [a.latitude - graus, a.longitude - graus] as L.LatLngTuple,
        [a.latitude + graus, a.longitude + graus] as L.LatLngTuple,
      ]);
    }
    if (pontos.length === 0) return;
    const limites = L.latLngBounds(pontos);
    const opcoes: L.FitBoundsOptions = { padding: [50, 50], maxZoom: visao === 'talhao' ? 18 : 17 };
    if (animar) this.mapa.flyToBounds(limites, { ...opcoes, duration: 0.7 });
    else this.mapa.fitBounds(limites, opcoes);
  }

  private desenharAreas(areas: UnirvExperimentalArea[]): void {
    this.grupoAreas.clearLayers();
    const grausRaio = RAIO_AREA_METROS / 111320;
    for (const area of areas) {
      // Estações vizinhas (< 1 km) com outra mais ao norte recebem o rótulo na borda sul.
      const temVizinhaAoNorte = areas.some(
        (outra) =>
          outra.id !== area.id &&
          outra.latitude > area.latitude &&
          this.distanciaMetros(area.latitude, area.longitude, outra.latitude, outra.longitude) < 1000,
      );
      L.circle([area.latitude, area.longitude], {
        radius: RAIO_AREA_METROS,
        color: '#e8b04f',
        weight: 2,
        dashArray: '7 7',
        fillColor: '#e8b04f',
        fillOpacity: 0.05,
        interactive: false,
      }).addTo(this.grupoAreas);
      const latitudeRotulo = temVizinhaAoNorte ? area.latitude - grausRaio : area.latitude + grausRaio;
      L.marker([latitudeRotulo, area.longitude], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: '',
          html: `<div class="tv-area-label"><b>UniRV</b>${this.escapar(area.nomeCurto)}</div>`,
          iconSize: undefined,
          iconAnchor: [0, temVizinhaAoNorte ? -4 : 22],
        }),
      }).addTo(this.grupoAreas);
    }
  }

  private desenharTalhoes(talhoes: PlotData[], indiceAtivo: number, foco: number): void {
    this.grupoTalhoes.clearLayers();
    this.grupoAmostras.clearLayers();

    talhoes.forEach((talhao, indice) => {
      if (talhao.amostras.length === 0) return;
      const ativo = indice === indiceAtivo;
      const forma = this.formaDoTalhao(talhao.amostras, ativo);
      forma.addTo(this.grupoTalhoes);
      if (!ativo) {
        forma.on('click', (evento: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(evento);
          this.lifeTable.selecionarTalhao(indice);
        });
        forma.bindTooltip(`${talhao.nome}: clique para editar`, { sticky: true });
      }

      // Rótulo no canto noroeste do polígono, fora dos marcadores das amostras
      const norte = Math.max(...talhao.amostras.map((a) => a.latitude)) + 0.00016;
      const oeste = Math.min(...talhao.amostras.map((a) => a.longitude)) - 0.00012;
      L.marker([norte, oeste], {
        interactive: false,
        keyboard: false,
        zIndexOffset: ativo ? 500 : 0,
        icon: L.divIcon({
          className: '',
          html: `<div class="tv-plot-label${ativo ? ' ativo' : ''}">${ativo ? this.escapar(talhao.nome) : 'T' + talhao.numero}</div>`,
          iconAnchor: [0, 18],
        }),
      }).addTo(this.grupoTalhoes);
    });

    const ativo = talhoes[indiceAtivo];
    if (!ativo) return;
    for (const amostra of ativo.amostras) {
      const emFoco = amostra.indice === foco;
      const marcador = L.marker([amostra.latitude, amostra.longitude], {
        draggable: true,
        autoPan: true,
        zIndexOffset: emFoco ? 1000 : 100,
        icon: L.divIcon({
          className: '',
          html: `<div class="tv-sample-marker${emFoco ? ' foco' : ''}">${amostra.indice + 1}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      });
      marcador.bindTooltip(
        `<b>A${amostra.indice + 1}</b> · ${amostra.latitude.toFixed(6)}, ${amostra.longitude.toFixed(6)}<br>${this.escapar(amostra.observacao ?? '')}`,
        { direction: 'top', offset: [0, -10] },
      );
      marcador.on('click', (evento: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(evento);
        this.amostraFoco.set(amostra.indice);
      });
      marcador.on('dragend', () => {
        const posicao = marcador.getLatLng();
        this.amostraFoco.set(amostra.indice);
        void this.lifeTable.updateSampleCoordinates(
          ativo.numero,
          amostra.indice,
          Math.round(posicao.lat * 1e6) / 1e6,
          Math.round(posicao.lng * 1e6) / 1e6,
        );
      });
      marcador.addTo(this.grupoAmostras);
    }
  }

  /** Polígono do talhão: envoltória convexa das amostras com margem de ~15 m. */
  private formaDoTalhao(amostras: SamplePoint[], ativo: boolean): L.Path {
    const estilo: L.PathOptions = ativo
      ? { color: COR_ATIVA, weight: 3, fillColor: COR_ATIVA, fillOpacity: 0.2 }
      : { color: '#fdf7ea', weight: 1.5, fillColor: '#fdf7ea', fillOpacity: 0.12, dashArray: '4 4' };
    const centro = this.centroide(amostras);
    const envoltoria = this.envoltoriaConvexa(amostras.map((a) => [a.longitude, a.latitude] as [number, number]));
    if (envoltoria.length < 3) {
      const raio = Math.max(25, ...amostras.map((a) => this.distanciaMetros(centro.latitude, centro.longitude, a.latitude, a.longitude) + 15));
      return L.circle([centro.latitude, centro.longitude], { ...estilo, radius: raio });
    }
    const margem = 0.00014;
    const vertices = envoltoria.map(([lng, lat]) => {
      const dx = lng - centro.longitude;
      const dy = lat - centro.latitude;
      const norma = Math.hypot(dx, dy) || 1;
      return [lat + (dy / norma) * margem, lng + (dx / norma) * margem] as L.LatLngTuple;
    });
    return L.polygon(vertices, estilo);
  }

  private envoltoriaConvexa(pontos: Array<[number, number]>): Array<[number, number]> {
    const unicos = Array.from(new Map(pontos.map((p) => [`${p[0]}|${p[1]}`, p])).values()).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (unicos.length < 3) return unicos;
    const cruz = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const inferior: Array<[number, number]> = [];
    for (const p of unicos) {
      while (inferior.length >= 2 && cruz(inferior[inferior.length - 2], inferior[inferior.length - 1], p) <= 0) inferior.pop();
      inferior.push(p);
    }
    const superior: Array<[number, number]> = [];
    for (let i = unicos.length - 1; i >= 0; i--) {
      const p = unicos[i];
      while (superior.length >= 2 && cruz(superior[superior.length - 2], superior[superior.length - 1], p) <= 0) superior.pop();
      superior.push(p);
    }
    superior.pop();
    inferior.pop();
    return inferior.concat(superior);
  }

  private centroide(amostras: SamplePoint[]): { latitude: number; longitude: number } {
    const n = amostras.length || 1;
    return {
      latitude: amostras.reduce((s, a) => s + a.latitude, 0) / n,
      longitude: amostras.reduce((s, a) => s + a.longitude, 0) / n,
    };
  }

  private distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number): number {
    return L.latLng(lat1, lng1).distanceTo(L.latLng(lat2, lng2));
  }

  private escapar(texto: string): string {
    return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  }
}
