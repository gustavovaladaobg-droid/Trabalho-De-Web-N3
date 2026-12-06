import {
  ClasseCriticidade,
  CriticalStageComparison,
  CriticalityRanking,
  KSummaryStats,
  MeanLifeTable,
  RankedStage,
  RankingCriterion,
} from './life-table.models';

/**
 * RF017/RF018: Ranking de Criticidade dos estágios imaturos (Aba 7).
 *
 * Reúne, para cada estágio, os indicadores das Abas 3 a 6 (MIx, 100qx, Sx, k̄x ± EP, bi, r, R², F, p)
 * e os ordena do mais crítico (1º) ao menos crítico segundo um de quatro critérios:
 *   podoler   Podoler & Rogers (1975): estágios com regressão significativa (p < 0,05) primeiro,
 *             ordenados pela maior inclinação bi; empate decidido pelo r de Varley & Gradwell (1960).
 *   mi        Maior Mortalidade Indispensável (%MIx, Pereira et al., 2018).
 *   potencial Potencial de aumento populacional: (1/Sx − 1)·100 = 100qx/(100 − 100qx)·100, quanto a
 *             população adulta cresceria se a mortalidade do estágio fosse zerada.
 *   r2        Maior coeficiente de determinação R² da regressão kx × Ktotal (empate: maior F da ANOVA).
 * O score é o valor do critério relativo ao 1º colocado (0..100%). Mesma lógica do backend
 * (LifeTableMathEngine.computeCriticalityRanking), o que garante a paridade numérica (TS-12).
 */
export function computeCriticalityRanking(
  media: MeanLifeTable,
  resumo: KSummaryStats,
  analise: CriticalStageComparison,
  criterio: RankingCriterion,
): CriticalityRanking {
  const criticoCodigo = analise.critico?.codigo ?? null;

  const base = media.rows
    .filter((row) => !row.isTerminal)
    .map((row) => {
      const reg = analise.estagios.find((e) => e.codigo === row.codigo);
      const k = resumo.estagios.find((e) => e.codigo === row.codigo);
      const b = reg?.b ?? 0;
      const significativo = reg?.significativo ?? false;
      const sx = row.Sx ?? 0;
      const classe: ClasseCriticidade =
        row.codigo === criticoCodigo ? 'chave' : significativo && b > 0 ? 'secundario' : 'estavel';
      return {
        codigo: row.codigo,
        label: row.label,
        b,
        ic95b: reg?.ic95b ?? ([0, 0] as [number, number]),
        r: reg?.r ?? 0,
        r2: reg?.r2 ?? 0,
        f: reg?.f ?? 0,
        p: reg?.p ?? 1,
        significativo,
        significancia: reg?.significancia ?? ('ns' as const),
        kMedio: k?.media ?? row.kx ?? 0,
        kEp: k?.ep ?? 0,
        mi: row.mi ?? 0,
        miPct: row.miPct ?? 0,
        q100: row.q100 ?? 0,
        sx,
        potencial: sx > 0 ? 1 / sx : null,
        aumentoPop: row.aumentoPop ?? 0,
        classe,
      };
    });

  const valor = (e: (typeof base)[number]): number => {
    switch (criterio) {
      case 'podoler':
        return e.b;
      case 'mi':
        return e.miPct;
      case 'potencial':
        return e.aumentoPop;
      case 'r2':
        return e.r2;
    }
  };

  const ordenados = [...base].sort((x, y) => {
    if (criterio === 'podoler') {
      const sx = x.significativo && x.b > 0 ? 1 : 0;
      const sy = y.significativo && y.b > 0 ? 1 : 0;
      if (sx !== sy) return sy - sx;
      if (y.b !== x.b) return y.b - x.b;
      return y.r - x.r;
    }
    if (criterio === 'r2' && y.r2 === x.r2) return y.f - x.f;
    return valor(y) - valor(x);
  });

  const maximo = Math.max(0, ...ordenados.map(valor));
  const estagios: RankedStage[] = ordenados.map((e, i) => {
    const v = valor(e);
    const score = maximo > 0 ? Math.max(0, Math.min(100, (Math.max(v, 0) / maximo) * 100)) : 0;
    const parcial = { ...e, posicao: i + 1, score, valorCriterio: v };
    return { ...parcial, justificativa: justificar(parcial, criterio) };
  });

  const fatorChave = analise.critico
    ? {
        codigo: analise.critico.codigo,
        label: analise.critico.label,
        b: analise.critico.b,
        p: analise.critico.p,
        significativo: analise.critico.significativo,
      }
    : null;

  return { criterio, n: analise.n, fatorChave, estagios, recomendacao: recomendar(estagios, criterio, media) };
}

/** Rótulo de cada critério (cartões da Aba 7 e textos). */
export const ROTULOS_CRITERIO: Record<RankingCriterion, string> = {
  podoler: 'Podoler & Rogers (bi) + Varley & Gradwell (r)',
  mi: 'Mortalidade Indispensável (MIx)',
  potencial: 'Potencial de Aumento Populacional (1/Sx)',
  r2: 'Determinação (R² / ANOVA)',
};

type Parcial = Omit<RankedStage, 'justificativa'>;

function n(valor: number, casas = 3): string {
  return Number.isFinite(valor) ? valor.toFixed(casas) : '–';
}

function nomeEstagio(e: { label: string; codigo: string }): string {
  return e.label.includes(`(${e.codigo})`) ? e.label : `${e.label} (${e.codigo})`;
}

function justificar(e: Parcial, criterio: RankingCriterion): string {
  const sig = e.significativo ? `significativa (p = ${n(e.p, 4)})` : `não significativa (p = ${n(e.p, 4)})`;
  switch (criterio) {
    case 'podoler':
      if (e.b <= 0) return `Inclinação nula ou negativa (b = ${n(e.b)}): a mortalidade desta fase não acompanha a variação de K total.`;
      return e.significativo
        ? `Regressão ${sig} com b = ${n(e.b)} e r = ${n(e.r)}: a fase responde por ${n(e.b * 100, 1)}% da variação de K total entre talhões.`
        : `b = ${n(e.b)} com regressão ${sig}: contribuição indicativa, sem evidência estatística a 5%.`;
    case 'mi':
      return `Mortalidade indispensável de ${n(e.miPct, 2)}% da coorte inicial: indivíduos que deixariam de morrer se a fase fosse protegida.`;
    case 'potencial':
      return e.potencial === null
        ? 'Sobrevivência nula na fase (Sx = 0): potencial de aumento indeterminado.'
        : `Sem a mortalidade da fase (100qx = ${n(e.q100, 2)}%), a população adulta seria multiplicada por ${n(e.potencial, 3)} (+${n(e.aumentoPop, 1)}%).`;
    case 'r2':
      return `R² = ${n(e.r2)} (F = ${n(e.f, 2)}, ${sig}): ${n(e.r2 * 100, 1)}% da variação de kx é explicada por K total.`;
  }
}

function recomendar(estagios: RankedStage[], criterio: RankingCriterion, media: MeanLifeTable): string {
  const [primeiro, segundo] = estagios;
  if (!primeiro) return 'Sem estágios imaturos com dados suficientes para orientar o manejo.';
  const p1 = nomeEstagio(primeiro);
  const p2 = segundo ? nomeEstagio(segundo) : null;
  const complemento = p2 ? ` Em seguida, monitore ${p2}, 2º colocado neste critério.` : '';
  switch (criterio) {
    case 'podoler':
      return primeiro.significativo && primeiro.b > 0
        ? `${p1} é o fator-chave (b = ${n(primeiro.b)}, p = ${n(primeiro.p, 4)}): é nesta fase que a mortalidade natural mais regula a população. ` +
            `Preserve e potencialize os agentes que atuam sobre ela (inimigos naturais, entomopatógenos) e evite inseticidas de amplo espectro que eliminem esse controle.${complemento}`
        : `Nenhuma regressão foi significativa a 5% com ${media.n} talhões; ${p1} tem a maior inclinação (b = ${n(primeiro.b)}), mas o diagnóstico é indicativo. ` +
            `Amplie a amostragem (mais talhões ou safras) antes de concentrar o manejo nesta fase.${complemento}`;
    case 'mi':
      return `${p1} concentra a maior mortalidade indispensável (${n(primeiro.miPct, 2)}% da coorte): os fatores que já matam nesta fase são os mais valiosos para o MIP e não devem ser substituídos por controle químico.${complemento}`;
    case 'potencial':
      return `Se a mortalidade de ${p1} fosse suprimida, a população adulta aumentaria ${n(primeiro.aumentoPop, 1)}%: esta é a fase em que a perda do controle natural traria o maior risco de surto. Priorize a conservação desse controle.${complemento}`;
    case 'r2':
      return `${p1} tem a regressão mais explicativa (R² = ${n(primeiro.r2)}, F = ${n(primeiro.f, 2)}): a mortalidade desta fase é a que melhor acompanha K total entre os talhões e serve de indicador para o monitoramento.${complemento}`;
  }
}
