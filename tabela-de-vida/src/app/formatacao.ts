import { Pipe, PipeTransform } from '@angular/core';

/** Número com casas fixas (padrão 4, RNF006); null/NaN viram "–". */
export function fmt(valor: number | null | undefined, casas = 4): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '–';
  const texto = valor.toFixed(casas);
  return texto === `-${(0).toFixed(casas)}` ? (0).toFixed(casas) : texto;
}

export function fmtPct(valor: number | null | undefined, casas = 2): string {
  const texto = fmt(valor, casas);
  return texto === '–' ? texto : `${texto}%`;
}

export function fmtInt(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '–';
  return Math.round(valor).toLocaleString('pt-BR');
}

/** "2026-11-10T08:30:00" -> "10/11/2026 08:30". */
export function fmtDataHora(iso: string | null | undefined): string {
  if (!iso) return '–';
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : iso;
}

/** "2026-11-10T08:30:00" -> "2026-11-10T08:30" (valor de input datetime-local). */
export function paraInputDataHora(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(iso);
  return m ? `${m[1]}T${m[2]}` : '';
}

export function normalizarBusca(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(valor: number | null | undefined, casas = 4): string {
    return fmt(valor, casas);
  }
}

@Pipe({ name: 'pct' })
export class PctPipe implements PipeTransform {
  transform(valor: number | null | undefined, casas = 2): string {
    return fmtPct(valor, casas);
  }
}

@Pipe({ name: 'dataHora' })
export class DataHoraPipe implements PipeTransform {
  transform(valor: string | null | undefined): string {
    return fmtDataHora(valor);
  }
}

@Pipe({ name: 'inteiro' })
export class InteiroPipe implements PipeTransform {
  transform(valor: number | null | undefined): string {
    return fmtInt(valor);
  }
}
