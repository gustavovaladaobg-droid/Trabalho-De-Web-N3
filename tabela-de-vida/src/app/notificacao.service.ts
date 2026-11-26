import { Injectable, signal } from '@angular/core';

export type TipoNotificacao = 'sucesso' | 'erro' | 'info';

export interface Notificacao {
  id: number;
  tipo: TipoNotificacao;
  texto: string;
}

/** Faixa de mensagens exibida no topo do conteúdo (confirmações e erros da API). */
@Injectable({ providedIn: 'root' })
export class NotificacaoService {
  readonly atual = signal<Notificacao | null>(null);

  private sequencia = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  sucesso(texto: string): void {
    this.exibir('sucesso', texto, 6000);
  }

  info(texto: string): void {
    this.exibir('info', texto, 6000);
  }

  erro(texto: string): void {
    this.exibir('erro', texto, 10000);
  }

  fechar(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.atual.set(null);
  }

  private exibir(tipo: TipoNotificacao, texto: string, duracaoMs: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.atual.set({ id: ++this.sequencia, tipo, texto });
    this.timer = setTimeout(() => this.atual.set(null), duracaoMs);
  }
}
