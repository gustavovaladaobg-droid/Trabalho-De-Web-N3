import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL, mensagemDeErro } from './api.config';
import { CulturaInfo, PragaInfo, UnirvExperimentalArea, UsuarioInfo } from './culturas-pragas.models';
import { NotificacaoService } from './notificacao.service';

export type EtapaAssistente = 1 | 2 | 3;

/**
 * Catálogos vindos do PostgreSQL (culturas com pragas, áreas da UniRV e usuários) e o estado
 * do assistente de configuração em 3 etapas (Cultura -> Praga -> Dimensionamento).
 */
@Injectable({ providedIn: 'root' })
export class SelecaoContextService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly notificacao = inject(NotificacaoService);

  readonly culturas = signal<CulturaInfo[]>([]);
  readonly areas = signal<UnirvExperimentalArea[]>([]);
  readonly usuarios = signal<UsuarioInfo[]>([]);
  readonly catalogoCarregado = signal(false);
  readonly carregandoCatalogo = signal(false);

  readonly assistenteAberto = signal(false);
  readonly etapa = signal<EtapaAssistente>(1);
  readonly culturaSelecionada = signal<CulturaInfo | null>(null);
  readonly pragaSelecionada = signal<PragaInfo | null>(null);

  readonly totalPragas = computed(() => this.culturas().reduce((acc, c) => acc + c.qtdPragas, 0));
  readonly areasPorId = computed(() => new Map(this.areas().map((a) => [a.id, a])));

  async carregarCatalogos(forcar = false): Promise<void> {
    if (this.carregandoCatalogo() || (this.catalogoCarregado() && !forcar)) return;
    this.carregandoCatalogo.set(true);
    try {
      const [culturas, areas, usuarios] = await Promise.all([
        firstValueFrom(this.http.get<CulturaInfo[]>(`${this.api}/catalogo/culturas`)),
        firstValueFrom(this.http.get<UnirvExperimentalArea[]>(`${this.api}/catalogo/areas-unirv`)),
        firstValueFrom(this.http.get<UsuarioInfo[]>(`${this.api}/catalogo/usuarios`)),
      ]);
      this.culturas.set(culturas);
      this.areas.set(areas);
      this.usuarios.set(usuarios);
      this.catalogoCarregado.set(true);
    } catch (erro) {
      this.notificacao.erro(mensagemDeErro(erro, 'Falha ao carregar catálogos'));
    } finally {
      this.carregandoCatalogo.set(false);
    }
  }

  abrirAssistente(etapa: EtapaAssistente = 1): void {
    if (etapa === 1) {
      this.culturaSelecionada.set(null);
      this.pragaSelecionada.set(null);
    }
    this.etapa.set(etapa);
    this.assistenteAberto.set(true);
    void this.carregarCatalogos();
  }

  fecharAssistente(): void {
    this.assistenteAberto.set(false);
  }

  selecionarCultura(cultura: CulturaInfo): void {
    this.culturaSelecionada.set(cultura);
    this.pragaSelecionada.set(null);
    this.etapa.set(2);
  }

  selecionarPraga(praga: PragaInfo): void {
    this.pragaSelecionada.set(praga);
    this.etapa.set(3);
  }

  voltarParaCulturas(): void {
    this.pragaSelecionada.set(null);
    this.etapa.set(1);
  }

  voltarParaPragas(): void {
    this.etapa.set(2);
  }

  area(id: string | null | undefined): UnirvExperimentalArea | undefined {
    return id ? this.areasPorId().get(id) : undefined;
  }
}
