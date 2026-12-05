/** Utilitários dos gráficos SVG nativos (Abas 4 a 6): escalas lineares, marcas de eixo e paleta. */

/** Cores das fases (mesma ordem em todos os gráficos). K total usa a tinta principal. */
export const CORES_FASES = ['#c2412d', '#3e7350', '#c58a1c', '#2f6690', '#8a4f9e', '#6d7f2a', '#b5537c', '#4f7c8a'];
export const COR_K_TOTAL = '#2a2118';

export function corDaFase(indice: number): string {
  return CORES_FASES[indice % CORES_FASES.length];
}

/** Escala linear do domínio [d0, d1] para o intervalo [r0, r1] (protegida contra domínio nulo). */
export function escalaLinear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const largura = d1 - d0;
  if (!Number.isFinite(largura) || Math.abs(largura) < 1e-12) {
    const meio = (r0 + r1) / 2;
    return () => meio;
  }
  return (v: number) => r0 + ((v - d0) / largura) * (r1 - r0);
}

/** Domínio "arredondado" com marcas de eixo legíveis (1, 2, 2,5 ou 5 × 10^n). */
export function dominioComMarcas(min: number, max: number, alvo = 5): { min: number; max: number; marcas: number[] } {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 1;
  if (hi - lo < 1e-9) {
    const folga = Math.abs(hi) > 1e-9 ? Math.abs(hi) * 0.25 : 0.1;
    lo -= folga;
    hi += folga;
  }
  const bruto = (hi - lo) / Math.max(alvo, 1);
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? 10 * potencia;
  const inicio = Math.floor(lo / passo) * passo;
  const fim = Math.ceil(hi / passo) * passo;
  const marcas: number[] = [];
  for (let v = inicio; v <= fim + passo / 2; v += passo) marcas.push(Math.abs(v) < passo / 1e6 ? 0 : Number(v.toFixed(10)));
  return { min: inicio, max: fim, marcas };
}

/** Pontos "x,y x,y ..." para <polyline>. */
export function pontosPolyline(xs: number[], ys: number[]): string {
  return xs.map((x, i) => `${x.toFixed(2)},${ys[i].toFixed(2)}`).join(' ');
}
