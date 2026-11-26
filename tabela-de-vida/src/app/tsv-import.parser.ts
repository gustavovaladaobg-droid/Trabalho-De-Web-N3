/* =========================================================================================
 * Parser tolerante para blocos copiados do Excel, LibreOffice Calc ou Google Sheets (RF009).
 *   - separadores: TAB, ponto e vírgula ou espaços;
 *   - blocos separados por "Talhão N" / "# Talhão N" ou por linha em branco;
 *   - cabeçalho opcional "Fases 1 2 3 ... n" define quantas colunas são amostras
 *     (colunas calculadas da planilha, como soma, lx, dx e 100qx, são ignoradas).
 * ========================================================================================= */

import { BlocoImportado } from './life-table.service';
import { StageDef } from './life-table.models';

export interface ResultadoImportacao {
  blocos: BlocoImportado[];
  avisos: string[];
  totalLinhasDados: number;
}

interface BlocoEmMontagem {
  numeroTalhao: number | null;
  amostrasCabecalho: number | null;
  linhas: Map<string, number[]>;
}

const PALAVRAS_IGNORADAS = new Set([
  'soma', 'lx', 'dx', 'k', 'mm', '100qx', '100rx', 'lx2', 'dx2', 'tabela', 'media', 'mort', 'mort.', 'desvp', 'errop',
  'resumo', 'anova', 'total', 'amostras', 'regressao', 'residuo', 'intersecao', 'k total', 'estatistica',
]);

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mapa de apelidos aceitos para cada fase do cenário (código, rótulo e nomes usuais). */
function construirApelidos(fases: StageDef[]): Map<string, string> {
  const mapa = new Map<string, string>();
  const ordenadas = [...fases].sort((a, b) => a.ordem - b.ordem);
  const adicionar = (apelido: string, codigo: string) => {
    const chave = normalizarTexto(apelido);
    if (chave && !mapa.has(chave)) mapa.set(chave, codigo);
  };
  for (const fase of ordenadas) {
    adicionar(fase.codigo, fase.codigo);
    adicionar(fase.label, fase.codigo);
    adicionar(fase.label.replace(/\(.*?\)/g, ''), fase.codigo);
    const numero = /^([nl])(\d+)$/i.exec(fase.codigo);
    if (numero) {
      adicionar(`${numero[1].toLowerCase() === 'n' ? 'ninfa' : 'larva'} ${numero[2]}`, fase.codigo);
      adicionar(`${numero[1].toLowerCase() === 'n' ? 'ninfa' : 'larva'}${numero[2]}`, fase.codigo);
    }
  }
  const inicial = ordenadas[0];
  const terminal = ordenadas[ordenadas.length - 1];
  if (inicial) ['ovo', 'ovos', 'egg', 'eggs', 'ov'].forEach((a) => adicionar(a, inicial.codigo));
  if (terminal) ['adulto', 'adultos', 'adult', 'ad', 'adultos vivos'].forEach((a) => adicionar(a, terminal.codigo));
  const pupa = ordenadas.find((f) => /^pu$/i.test(f.codigo));
  if (pupa) ['pupa', 'pupas'].forEach((a) => adicionar(a, pupa.codigo));
  const prePupa = ordenadas.find((f) => /^pp$/i.test(f.codigo));
  if (prePupa) ['pre-pupa', 'pre pupa', 'prepupa'].forEach((a) => adicionar(a, prePupa.codigo));
  return mapa;
}

function separarCampos(linha: string): string[] {
  if (linha.includes('\t')) return linha.split('\t').map((c) => c.trim());
  if (linha.includes(';')) return linha.split(';').map((c) => c.trim());
  return linha.trim().split(/\s+/);
}

function paraNumero(campo: string): number | null {
  const limpo = campo.replace(/\s/g, '');
  if (!/^-?\d+([.,]\d+)?$/.test(limpo)) return null;
  return Number(limpo.replace(',', '.'));
}

export function parseTSV(texto: string, fases: StageDef[], numAmostrasPadrao: number): ResultadoImportacao {
  const apelidos = construirApelidos(fases);
  const avisos: string[] = [];
  const blocos: BlocoImportado[] = [];
  let totalLinhasDados = 0;
  let atual: BlocoEmMontagem = { numeroTalhao: null, amostrasCabecalho: null, linhas: new Map() };
  let ignorandoSecao = false;

  const fecharBloco = () => {
    if (atual.linhas.size > 0) {
      const contagens: Record<string, number[]> = {};
      let numAmostras = atual.amostrasCabecalho ?? 0;
      for (const valores of atual.linhas.values()) numAmostras = Math.max(numAmostras, valores.length);
      for (const [codigo, valores] of atual.linhas) {
        contagens[codigo] = Array.from({ length: numAmostras }, (_, i) => valores[i] ?? 0);
      }
      blocos.push({ numeroTalhao: atual.numeroTalhao, numAmostras: Math.max(numAmostras, 1), contagens });
    }
    atual = { numeroTalhao: null, amostrasCabecalho: null, linhas: new Map() };
  };

  const linhas = texto.replace(/\r\n?/g, '\n').split('\n');
  linhas.forEach((linhaBruta, indiceLinha) => {
    const numeroLinha = indiceLinha + 1;
    if (!linhaBruta.trim()) {
      fecharBloco();
      return;
    }

    // Marcador de talhão: "Talhão 3", "# Talhão 3", "Talhao 3" (com ou sem cabeçalho na mesma linha)
    let iniciouBloco = false;
    let conteudo = linhaBruta;
    const marcador = /^[\s#]*talh[aã]o[\s:.-]*(\d+)?/i.exec(linhaBruta);
    if (marcador) {
      fecharBloco();
      atual.numeroTalhao = marcador[1] ? Number(marcador[1]) : null;
      iniciouBloco = true;
      ignorandoSecao = false;
      conteudo = linhaBruta.slice(marcador[0].length);
    }

    let campos = separarCampos(conteudo);
    while (campos.length > 0 && campos[0] === '') campos.shift();
    while (campos.length > 0 && campos[campos.length - 1] === '') campos.pop();
    if (campos.length === 0) return;

    // Seções calculadas da planilha (Tabela Média, Resumo, ANOVA...) são ignoradas até o próximo talhão
    if (/^(tabela|resumo|anova|estatistica|desvp|errop)/.test(normalizarTexto(campos[0]))) {
      fecharBloco();
      ignorandoSecao = true;
      return;
    }
    if (ignorandoSecao) return;

    // Cabeçalho: "Fases desenvolvimento 1 2 3 ... n" ou apenas "1 2 3 ... n"
    let inicioNumeros = 0;
    while (inicioNumeros < campos.length && paraNumero(campos[inicioNumeros]) === null) inicioNumeros++;
    const rotulo = campos.slice(0, inicioNumeros).join(' ');
    const rotuloNorm = normalizarTexto(rotulo);
    let sequencia = 0;
    for (let i = inicioNumeros; i < campos.length; i++) {
      if (paraNumero(campos[i]) === sequencia + 1) sequencia++;
      else break;
    }
    const pareceCabecalho = (rotuloNorm === '' || rotuloNorm.startsWith('fase') || rotuloNorm.startsWith('estagio')) && sequencia >= 1 && (rotuloNorm !== '' || sequencia >= 2);
    if (pareceCabecalho && !apelidos.has(rotuloNorm)) {
      if (atual.linhas.size > 0 && !iniciouBloco) fecharBloco();
      atual.amostrasCabecalho = sequencia;
      return;
    }
    if (campos.length === 0) return;

    // Linha de dados: identifica a fase pelo maior prefixo textual reconhecido
    let codigo: string | undefined;
    let consumidos = 0;
    for (let n = Math.min(inicioNumeros, 3); n >= 1 && !codigo; n--) {
      const candidato = normalizarTexto(campos.slice(0, n).join(' '));
      if (apelidos.has(candidato)) {
        codigo = apelidos.get(candidato);
        consumidos = n;
      }
    }
    // "Ninfa 1" separado por espaços: rótulo + número colado no primeiro valor
    if (!codigo && inicioNumeros >= 1 && campos.length > inicioNumeros) {
      const candidato = normalizarTexto(`${campos.slice(0, inicioNumeros).join(' ')} ${campos[inicioNumeros]}`);
      if (apelidos.has(candidato)) {
        codigo = apelidos.get(candidato);
        consumidos = inicioNumeros + 1;
      }
    }
    if (!codigo) {
      if (inicioNumeros > 0 && !PALAVRAS_IGNORADAS.has(rotuloNorm) && !PALAVRAS_IGNORADAS.has(rotuloNorm.split(' ')[0])) {
        avisos.push(`Linha ${numeroLinha}: fase "${rotulo}" não existe no cenário e foi ignorada.`);
      }
      return;
    }

    const valores: number[] = [];
    for (const campo of campos.slice(consumidos)) {
      if (campo === '') {
        valores.push(0);
        continue;
      }
      const numero = paraNumero(campo);
      if (numero === null) break;
      valores.push(numero);
    }
    const limite = atual.amostrasCabecalho ?? (valores.length > numAmostrasPadrao ? numAmostrasPadrao : valores.length);
    const recortados = valores.slice(0, limite).map((v) => {
      if (v < 0) {
        avisos.push(`Linha ${numeroLinha}: valor negativo (${v}) convertido para 0.`);
        return 0;
      }
      if (!Number.isInteger(v)) {
        avisos.push(`Linha ${numeroLinha}: valor ${v} arredondado para ${Math.round(v)}.`);
      }
      return Math.round(v);
    });
    if (recortados.length === 0) {
      avisos.push(`Linha ${numeroLinha}: fase ${codigo} sem valores numéricos.`);
      return;
    }

    if (atual.linhas.has(codigo as string)) {
      const amostrasCabecalho = atual.amostrasCabecalho;
      fecharBloco();
      atual.amostrasCabecalho = amostrasCabecalho;
    }
    atual.linhas.set(codigo as string, recortados);
    totalLinhasDados++;
  });
  fecharBloco();

  return { blocos, avisos, totalLinhasDados };
}

/** Exemplo de teste no mesmo layout da planilha (cabeçalho por talhão e uma linha por fase). */
export function gerarExemploTSV(fases: StageDef[], numAmostras: number, qtdTalhoes = 3): string {
  const ordenadas = [...fases].sort((a, b) => a.ordem - b.ordem);
  let semente = 20261110;
  const aleatorio = () => {
    semente = (semente * 1103515245 + 12345) % 2147483648;
    return semente / 2147483648;
  };
  const linhas: string[] = [];
  for (let t = 1; t <= qtdTalhoes; t++) {
    linhas.push(['Talhão ' + t, 'Fases', ...Array.from({ length: numAmostras }, (_, i) => String(i + 1))].join('\t'));
    const coortes = Array.from({ length: numAmostras }, () => 6 + Math.floor(aleatorio() * 10));
    const porFase = ordenadas.map(() => new Array<number>(numAmostras).fill(0));
    coortes.forEach((coorte, j) => {
      let vivos = coorte;
      ordenadas.forEach((fase, i) => {
        if (i === ordenadas.length - 1) {
          porFase[i][j] = vivos;
          return;
        }
        const taxa = i === 0 ? 0.25 + aleatorio() * 0.2 : 0.05 + aleatorio() * 0.25;
        const mortos = Math.min(vivos, Math.round(vivos * taxa));
        porFase[i][j] = mortos;
        vivos -= mortos;
      });
    });
    ordenadas.forEach((fase, i) => linhas.push(['', fase.codigo, ...porFase[i].map(String)].join('\t')));
    linhas.push('');
  }
  return linhas.join('\n').trimEnd();
}
