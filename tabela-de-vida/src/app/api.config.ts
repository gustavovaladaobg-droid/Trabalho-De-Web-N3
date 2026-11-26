import { HttpErrorResponse } from '@angular/common/http';
import { InjectionToken } from '@angular/core';

/** Endereço da API REST do backend Express (porta 3000). */
export const API_URL = new InjectionToken<string>('API_URL', {
  providedIn: 'root',
  factory: () => 'http://localhost:3000/api',
});

/** Extrai a mensagem do JSON padronizado do ErrorHandlerMiddleware ({ status, erro, timestamp }). */
export function mensagemDeErro(erro: unknown, contexto?: string): string {
  if (erro instanceof HttpErrorResponse) {
    if (erro.status === 0) {
      return 'Não foi possível conectar à API em http://localhost:3000. Verifique se o backend está rodando (./start-backend.sh).';
    }
    const corpo = erro.error as { erro?: string } | null;
    const texto = corpo?.erro ?? erro.message;
    return contexto ? `${contexto}: ${texto}` : texto;
  }
  const texto = erro instanceof Error ? erro.message : String(erro);
  return contexto ? `${contexto}: ${texto}` : texto;
}
