import { Transform } from 'class-transformer';

/** Remove espaços nas bordas de campos de texto antes da validação. */
export const Aparar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Converte texto vazio em null (campos opcionais anuláveis). */
export const VazioParaNulo = () =>
  Transform(({ value }) => (typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value));

/** Códigos de fase: letras (com acento), números, hífen e sublinhado, até 20 caracteres. */
export const CODIGO_FASE = /^[A-Za-zÀ-ÿ0-9_-]{1,20}$/;

export const LIMITES = {
  talhoesCriacao: { min: 2, max: 50 },
  talhoesColeta: { min: 2, max: 100 },
  amostras: { min: 1, max: 100 },
  fases: { min: 2, max: 20 },
} as const;
