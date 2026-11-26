import { Injectable } from '@nestjs/common';
import { DatabaseConnection, SqlExecutor, TransactionClient } from '../config/DatabaseConnection';
import {
  CenarioAnaliticoModel,
  ContagensPorFase,
  FaseCenarioModel,
  FasePersistencia,
  NovoCenarioPersistencia,
  PontoAmostralModel,
  TalhaoModel,
  TalhaoPersistencia,
} from '../models/DomainModels';

interface CenarioRow {
  id: string;
  nome: string;
  usuario_id: number | null;
  usuario_nome: string;
  cultura_id: string;
  cultura_nome: string;
  cultura_nome_cientifico: string;
  cultura_imagem: string;
  praga_id: string;
  praga_nome_comum: string;
  praga_nome_cientifico: string;
  praga_ordem: string | null;
  praga_imagem: string;
  fase_critica_tipica: string | null;
  area_experimental_id: string | null;
  area_nome: string | null;
  num_talhoes: number;
  num_amostras_por_talhao: number;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

interface FaseRow {
  cenario_id: string;
  codigo_fase: string;
  label: string;
  ordem: number;
  is_initial: boolean;
  is_terminal: boolean;
  is_nymph: boolean;
}

interface TalhaoRow {
  id: number;
  cenario_id: string;
  numero_talhao: number;
  nome: string;
  area_experimental_id: string | null;
}

interface AmostraRow {
  talhao_id: number;
  indice_amostra: number;
  latitude: number;
  longitude: number;
  data_hora_coleta: string;
  observacao: string | null;
}

interface ContagemRow {
  talhao_id: number;
  indice_amostra: number;
  codigo_fase: string;
  quantidade: number;
}

export interface TalhaoComAmostras {
  id: number;
  numero: number;
  nome: string;
  areaExperimentalId: string | null;
  amostras: PontoAmostralModel[];
}

export interface MetadadosPersistencia {
  nome?: string;
  usuarioNome?: string;
  usuarioId?: number | null;
  criadoEm?: string;
  observacoes?: string | null;
}

/**
 * Encapsula toda a leitura e escrita relacional dos cenários analíticos
 * (cenarios_analiticos, cenario_fases, talhoes, amostras_coleta e contagens_fase).
 */
@Injectable()
export class CenarioRepository {
  private static readonly SELECT_CENARIO = `
    SELECT c.id, c.nome, c.usuario_id, c.usuario_nome,
           c.cultura_id, cu.nome AS cultura_nome, cu.nome_cientifico AS cultura_nome_cientifico, cu.imagem AS cultura_imagem,
           c.praga_id, p.nome_comum AS praga_nome_comum, p.nome_cientifico AS praga_nome_cientifico,
           p.ordem AS praga_ordem, p.imagem AS praga_imagem, p.fase_critica_tipica,
           c.area_experimental_id, ae.nome_curto AS area_nome,
           c.num_talhoes, c.num_amostras_por_talhao, c.observacoes, c.ativo,
           to_char(c.criado_em, 'YYYY-MM-DD"T"HH24:MI:SS') AS criado_em,
           to_char(c.atualizado_em, 'YYYY-MM-DD"T"HH24:MI:SS') AS atualizado_em
      FROM cenarios_analiticos c
      JOIN culturas cu ON cu.id = c.cultura_id
      JOIN pragas p ON p.id = c.praga_id
      LEFT JOIN areas_experimentais ae ON ae.id = c.area_experimental_id`;

  constructor(private readonly db: DatabaseConnection) {}

  // -------------------------------------------------------------------------------------
  // Leitura
  // -------------------------------------------------------------------------------------

  async listarTodosCenariosCompletos(): Promise<CenarioAnaliticoModel[]> {
    const cenarios = await this.db.query<CenarioRow>(
      `${CenarioRepository.SELECT_CENARIO} ORDER BY c.criado_em DESC, c.id`,
    );
    return this.montarCenarios(this.db, cenarios.rows);
  }

  async buscarCenarioPorId(id: string, executor: SqlExecutor = this.db): Promise<CenarioAnaliticoModel | null> {
    const cenarios = await executor.query<CenarioRow>(`${CenarioRepository.SELECT_CENARIO} WHERE c.id = $1`, [id]);
    if (cenarios.rowCount === 0) {
      return null;
    }
    const [cenario] = await this.montarCenarios(executor, cenarios.rows);
    return cenario;
  }

  async existeCenario(id: string): Promise<boolean> {
    const result = await this.db.query('SELECT 1 FROM cenarios_analiticos WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  async contarCenarios(): Promise<number> {
    const result = await this.db.query<{ total: number }>('SELECT COUNT(*)::int AS total FROM cenarios_analiticos');
    return result.rows[0]?.total ?? 0;
  }

  async buscarTalhao(cenarioId: string, numeroTalhao: number): Promise<TalhaoComAmostras | null> {
    const talhao = await this.db.query<TalhaoRow>(
      `SELECT id, cenario_id, numero_talhao, nome, area_experimental_id
         FROM talhoes
        WHERE cenario_id = $1 AND numero_talhao = $2`,
      [cenarioId, numeroTalhao],
    );
    if (talhao.rowCount === 0) {
      return null;
    }
    const amostras = await this.db.query<AmostraRow>(
      `SELECT talhao_id, indice_amostra, latitude, longitude, data_hora_coleta, observacao
         FROM amostras_coleta
        WHERE talhao_id = $1
        ORDER BY indice_amostra`,
      [talhao.rows[0].id],
    );
    const row = talhao.rows[0];
    return {
      id: row.id,
      numero: row.numero_talhao,
      nome: row.nome,
      areaExperimentalId: row.area_experimental_id,
      amostras: amostras.rows.map((a) => this.mapAmostra(a)),
    };
  }

  async listarCodigosFases(cenarioId: string): Promise<string[]> {
    const result = await this.db.query<{ codigo_fase: string }>(
      'SELECT codigo_fase FROM cenario_fases WHERE cenario_id = $1 ORDER BY ordem',
      [cenarioId],
    );
    return result.rows.map((row) => row.codigo_fase);
  }

  async buscarCenarioMaisRecenteId(): Promise<string | null> {
    const result = await this.db.query<{ id: string }>(
      'SELECT id FROM cenarios_analiticos ORDER BY criado_em DESC, id LIMIT 1',
    );
    return result.rowCount === 0 ? null : result.rows[0].id;
  }

  // -------------------------------------------------------------------------------------
  // Escrita (sempre transacional quando envolve mais de uma tabela)
  // -------------------------------------------------------------------------------------

  async criarCenario(dados: NovoCenarioPersistencia, agora: string): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query('UPDATE cenarios_analiticos SET ativo = FALSE WHERE ativo');
      await client.query(
        `INSERT INTO cenarios_analiticos (
           id, nome, usuario_id, usuario_nome, cultura_id, praga_id, area_experimental_id,
           num_talhoes, num_amostras_por_talhao, observacoes, ativo, criado_em, atualizado_em
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $11)`,
        [
          dados.id,
          dados.nome,
          dados.usuarioId,
          dados.usuarioNome,
          dados.culturaId,
          dados.pragaId,
          dados.areaExperimentalId,
          dados.numTalhoes,
          dados.numAmostrasPorTalhao,
          dados.observacoes,
          agora,
        ],
      );
      await this.inserirFases(client, dados.id, dados.fases);
      await this.inserirTalhoes(client, dados.id, dados.talhoes);
    });
  }

  async atualizarMetadados(id: string, campos: MetadadosPersistencia, agora: string): Promise<boolean> {
    const sets: string[] = [];
    const params: unknown[] = [id];
    const add = (coluna: string, valor: unknown) => {
      params.push(valor);
      sets.push(`${coluna} = $${params.length}`);
    };

    if (campos.nome !== undefined) add('nome', campos.nome);
    if (campos.usuarioNome !== undefined) {
      add('usuario_nome', campos.usuarioNome);
      add('usuario_id', campos.usuarioId ?? null);
    }
    if (campos.criadoEm !== undefined) add('criado_em', campos.criadoEm);
    if (campos.observacoes !== undefined) add('observacoes', campos.observacoes);
    add('atualizado_em', agora);

    const result = await this.db.query(`UPDATE cenarios_analiticos SET ${sets.join(', ')} WHERE id = $1`, params);
    return (result.rowCount ?? 0) > 0;
  }

  /** Substitui fases, talhões, amostras e contagens do cenário em uma única transação. */
  async substituirTalhoesEFases(
    id: string,
    fases: FasePersistencia[],
    talhoes: TalhaoPersistencia[],
    numAmostrasPorTalhao: number,
    agora: string,
  ): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query('DELETE FROM cenario_fases WHERE cenario_id = $1', [id]);
      await client.query('DELETE FROM talhoes WHERE cenario_id = $1', [id]);
      await this.inserirFases(client, id, fases);
      await this.inserirTalhoes(client, id, talhoes);
      await client.query(
        `UPDATE cenarios_analiticos
            SET num_talhoes = $2, num_amostras_por_talhao = $3, atualizado_em = $4
          WHERE id = $1`,
        [id, talhoes.length, numAmostrasPorTalhao, agora],
      );
    });
  }

  /** Upsert de 1 célula da matriz (talhão × amostra × fase). */
  async atualizarValorAmostra(
    cenarioId: string,
    numeroTalhao: number,
    codigoFase: string,
    indiceAmostra: number,
    quantidade: number,
    agora: string,
  ): Promise<boolean> {
    return this.db.withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO contagens_fase (talhao_id, indice_amostra, codigo_fase, quantidade)
         SELECT t.id, $3, $4, $5
           FROM talhoes t
          WHERE t.cenario_id = $1 AND t.numero_talhao = $2
         ON CONFLICT (talhao_id, indice_amostra, codigo_fase)
         DO UPDATE SET quantidade = EXCLUDED.quantidade
         RETURNING talhao_id`,
        [cenarioId, numeroTalhao, indiceAmostra, codigoFase, quantidade],
      );
      if ((result.rowCount ?? 0) === 0) {
        return false;
      }
      await this.marcarAtualizado(client, cenarioId, agora);
      return true;
    });
  }

  /** Atualiza coordenadas (e opcionalmente a área experimental) das amostras de um talhão. */
  async atualizarCoordenadasTalhao(
    cenarioId: string,
    talhaoId: number,
    amostras: Array<{ indice: number; latitude: number; longitude: number; observacao?: string | null }>,
    areaExperimentalId: string | null | undefined,
    agora: string,
  ): Promise<void> {
    await this.db.withTransaction(async (client) => {
      if (areaExperimentalId !== undefined) {
        await client.query('UPDATE talhoes SET area_experimental_id = $2 WHERE id = $1', [talhaoId, areaExperimentalId]);
      }
      await client.query(
        `UPDATE amostras_coleta a
            SET latitude = v.lat, longitude = v.lng, observacao = COALESCE(v.obs, a.observacao)
           FROM unnest($2::int[], $3::numeric[], $4::numeric[], $5::text[]) AS v(indice, lat, lng, obs)
          WHERE a.talhao_id = $1 AND a.indice_amostra = v.indice`,
        [
          talhaoId,
          amostras.map((a) => a.indice),
          amostras.map((a) => a.latitude),
          amostras.map((a) => a.longitude),
          amostras.map((a) => a.observacao ?? null),
        ],
      );
      await this.marcarAtualizado(client, cenarioId, agora);
    });
  }

  /** Ativa um cenário e desativa os demais (somente um cenário em execução por vez). */
  async ativarCenario(id: string): Promise<boolean> {
    return this.db.withTransaction(async (client) => {
      const existe = await client.query('SELECT 1 FROM cenarios_analiticos WHERE id = $1', [id]);
      if ((existe.rowCount ?? 0) === 0) {
        return false;
      }
      await client.query('UPDATE cenarios_analiticos SET ativo = (id = $1)', [id]);
      return true;
    });
  }

  /** Clona metadados, fases, talhões, amostras e contagens em uma única transação. */
  async duplicarCenario(origemId: string, novoId: string, novoNome: string, agora: string): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO cenarios_analiticos (
           id, nome, usuario_id, usuario_nome, cultura_id, praga_id, area_experimental_id,
           num_talhoes, num_amostras_por_talhao, observacoes, ativo, criado_em, atualizado_em
         )
         SELECT $2, $3, usuario_id, usuario_nome, cultura_id, praga_id, area_experimental_id,
                num_talhoes, num_amostras_por_talhao, observacoes, FALSE, $4, $4
           FROM cenarios_analiticos
          WHERE id = $1`,
        [origemId, novoId, novoNome, agora],
      );
      await client.query(
        `INSERT INTO cenario_fases (cenario_id, codigo_fase, label, ordem, is_initial, is_terminal, is_nymph)
         SELECT $2, codigo_fase, label, ordem, is_initial, is_terminal, is_nymph
           FROM cenario_fases
          WHERE cenario_id = $1`,
        [origemId, novoId],
      );
      await client.query(
        `INSERT INTO talhoes (cenario_id, numero_talhao, nome, area_experimental_id)
         SELECT $2, numero_talhao, nome, area_experimental_id
           FROM talhoes
          WHERE cenario_id = $1`,
        [origemId, novoId],
      );
      await client.query(
        `INSERT INTO amostras_coleta (talhao_id, indice_amostra, latitude, longitude, data_hora_coleta, observacao)
         SELECT nt.id, a.indice_amostra, a.latitude, a.longitude, a.data_hora_coleta, a.observacao
           FROM amostras_coleta a
           JOIN talhoes ot ON ot.id = a.talhao_id AND ot.cenario_id = $1
           JOIN talhoes nt ON nt.cenario_id = $2 AND nt.numero_talhao = ot.numero_talhao`,
        [origemId, novoId],
      );
      await client.query(
        `INSERT INTO contagens_fase (talhao_id, indice_amostra, codigo_fase, quantidade)
         SELECT nt.id, cf.indice_amostra, cf.codigo_fase, cf.quantidade
           FROM contagens_fase cf
           JOIN talhoes ot ON ot.id = cf.talhao_id AND ot.cenario_id = $1
           JOIN talhoes nt ON nt.cenario_id = $2 AND nt.numero_talhao = ot.numero_talhao`,
        [origemId, novoId],
      );
    });
  }

  /** Remove o cenário; talhões, amostras e contagens saem por ON DELETE CASCADE. */
  async excluirCenario(id: string): Promise<{ excluido: boolean; eraAtivo: boolean }> {
    const result = await this.db.query<{ ativo: boolean }>(
      'DELETE FROM cenarios_analiticos WHERE id = $1 RETURNING ativo',
      [id],
    );
    return { excluido: (result.rowCount ?? 0) > 0, eraAtivo: result.rows[0]?.ativo ?? false };
  }

  // -------------------------------------------------------------------------------------
  // Auxiliares
  // -------------------------------------------------------------------------------------

  private async marcarAtualizado(client: TransactionClient, cenarioId: string, agora: string): Promise<void> {
    await client.query('UPDATE cenarios_analiticos SET atualizado_em = $2 WHERE id = $1', [cenarioId, agora]);
  }

  private async inserirFases(client: TransactionClient, cenarioId: string, fases: FasePersistencia[]): Promise<void> {
    if (fases.length === 0) {
      return;
    }
    await client.query(
      `INSERT INTO cenario_fases (cenario_id, codigo_fase, label, ordem, is_initial, is_terminal, is_nymph)
       SELECT $1, f.codigo, f.label, f.ordem, f.ini, f.term, f.nymph
         FROM unnest($2::text[], $3::text[], $4::int[], $5::bool[], $6::bool[], $7::bool[])
              AS f(codigo, label, ordem, ini, term, nymph)`,
      [
        cenarioId,
        fases.map((f) => f.codigo),
        fases.map((f) => f.label),
        fases.map((f) => f.ordem),
        fases.map((f) => f.isInitial),
        fases.map((f) => f.isTerminal),
        fases.map((f) => f.isNymph),
      ],
    );
  }

  private async inserirTalhoes(client: TransactionClient, cenarioId: string, talhoes: TalhaoPersistencia[]): Promise<void> {
    if (talhoes.length === 0) {
      return;
    }
    const inseridos = await client.query<{ id: number; numero_talhao: number }>(
      `INSERT INTO talhoes (cenario_id, numero_talhao, nome, area_experimental_id)
       SELECT $1, t.numero, t.nome, t.area
         FROM unnest($2::int[], $3::text[], $4::text[]) AS t(numero, nome, area)
       RETURNING id, numero_talhao`,
      [
        cenarioId,
        talhoes.map((t) => t.numero),
        talhoes.map((t) => t.nome),
        talhoes.map((t) => t.areaExperimentalId),
      ],
    );
    const idPorNumero = new Map(inseridos.rows.map((row) => [row.numero_talhao, row.id]));

    const amostras = { talhao: [] as number[], indice: [] as number[], lat: [] as number[], lng: [] as number[], data: [] as string[], obs: [] as (string | null)[] };
    const contagens = { talhao: [] as number[], indice: [] as number[], codigo: [] as string[], quantidade: [] as number[] };

    for (const talhao of talhoes) {
      const talhaoId = idPorNumero.get(talhao.numero);
      if (talhaoId === undefined) continue;
      for (const amostra of talhao.amostras) {
        amostras.talhao.push(talhaoId);
        amostras.indice.push(amostra.indice);
        amostras.lat.push(amostra.latitude);
        amostras.lng.push(amostra.longitude);
        amostras.data.push(amostra.dataHoraColeta);
        amostras.obs.push(amostra.observacao);
      }
      for (const [codigo, valores] of Object.entries(talhao.contagens)) {
        valores.forEach((quantidade, indice) => {
          contagens.talhao.push(talhaoId);
          contagens.indice.push(indice);
          contagens.codigo.push(codigo);
          contagens.quantidade.push(quantidade);
        });
      }
    }

    if (amostras.talhao.length > 0) {
      await client.query(
        `INSERT INTO amostras_coleta (talhao_id, indice_amostra, latitude, longitude, data_hora_coleta, observacao)
         SELECT * FROM unnest($1::int[], $2::int[], $3::numeric[], $4::numeric[], $5::text[], $6::text[])`,
        [amostras.talhao, amostras.indice, amostras.lat, amostras.lng, amostras.data, amostras.obs],
      );
    }
    if (contagens.talhao.length > 0) {
      await client.query(
        `INSERT INTO contagens_fase (talhao_id, indice_amostra, codigo_fase, quantidade)
         SELECT * FROM unnest($1::int[], $2::int[], $3::text[], $4::numeric[])`,
        [contagens.talhao, contagens.indice, contagens.codigo, contagens.quantidade],
      );
    }
  }

  private async montarCenarios(executor: SqlExecutor, rows: CenarioRow[]): Promise<CenarioAnaliticoModel[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const [fases, talhoes, amostras, contagens] = await Promise.all([
      executor.query<FaseRow>(
        `SELECT cenario_id, codigo_fase, label, ordem, is_initial, is_terminal, is_nymph
           FROM cenario_fases
          WHERE cenario_id = ANY($1::text[])
          ORDER BY cenario_id, ordem`,
        [ids],
      ),
      executor.query<TalhaoRow>(
        `SELECT id, cenario_id, numero_talhao, nome, area_experimental_id
           FROM talhoes
          WHERE cenario_id = ANY($1::text[])
          ORDER BY cenario_id, numero_talhao`,
        [ids],
      ),
      executor.query<AmostraRow>(
        `SELECT a.talhao_id, a.indice_amostra, a.latitude, a.longitude, a.data_hora_coleta, a.observacao
           FROM amostras_coleta a
           JOIN talhoes t ON t.id = a.talhao_id
          WHERE t.cenario_id = ANY($1::text[])
          ORDER BY a.talhao_id, a.indice_amostra`,
        [ids],
      ),
      executor.query<ContagemRow>(
        `SELECT cf.talhao_id, cf.indice_amostra, cf.codigo_fase, cf.quantidade
           FROM contagens_fase cf
           JOIN talhoes t ON t.id = cf.talhao_id
          WHERE t.cenario_id = ANY($1::text[])`,
        [ids],
      ),
    ]);

    const fasesPorCenario = this.agrupar(fases.rows, (row) => row.cenario_id);
    const talhoesPorCenario = this.agrupar(talhoes.rows, (row) => row.cenario_id);
    const amostrasPorTalhao = this.agrupar(amostras.rows, (row) => row.talhao_id);
    const contagensPorTalhao = this.agrupar(contagens.rows, (row) => row.talhao_id);

    return rows.map((row) => {
      const fasesCenario: FaseCenarioModel[] = (fasesPorCenario.get(row.id) ?? []).map((fase) => ({
        codigo: fase.codigo_fase,
        label: fase.label,
        ordem: fase.ordem,
        isInitial: fase.is_initial,
        isTerminal: fase.is_terminal,
        isNymph: fase.is_nymph,
      }));
      const numAmostras = row.num_amostras_por_talhao;

      const talhoesCenario: TalhaoModel[] = (talhoesPorCenario.get(row.id) ?? []).map((talhao) => {
        const contagensMatriz: ContagensPorFase = {};
        for (const fase of fasesCenario) {
          contagensMatriz[fase.codigo] = new Array<number>(numAmostras).fill(0);
        }
        for (const contagem of contagensPorTalhao.get(talhao.id) ?? []) {
          const vetor = contagensMatriz[contagem.codigo_fase];
          if (vetor && contagem.indice_amostra < numAmostras) {
            vetor[contagem.indice_amostra] = contagem.quantidade;
          }
        }
        return {
          id: talhao.id,
          numero: talhao.numero_talhao,
          nome: talhao.nome,
          areaExperimentalId: talhao.area_experimental_id,
          amostras: (amostrasPorTalhao.get(talhao.id) ?? [])
            .filter((amostra) => amostra.indice_amostra < numAmostras)
            .map((amostra) => this.mapAmostra(amostra)),
          contagens: contagensMatriz,
        };
      });

      return {
        id: row.id,
        nome: row.nome,
        usuarioId: row.usuario_id,
        usuarioNome: row.usuario_nome,
        culturaId: row.cultura_id,
        culturaNome: row.cultura_nome,
        culturaNomeCientifico: row.cultura_nome_cientifico,
        culturaImagem: row.cultura_imagem,
        pragaId: row.praga_id,
        pragaNomeComum: row.praga_nome_comum,
        pragaNomeCientifico: row.praga_nome_cientifico,
        pragaOrdem: row.praga_ordem,
        pragaImagem: row.praga_imagem,
        faseCriticaTipica: row.fase_critica_tipica,
        areaExperimentalId: row.area_experimental_id,
        areaExperimentalNome: row.area_nome,
        numTalhoes: row.num_talhoes,
        numAmostrasPorTalhao: numAmostras,
        observacoes: row.observacoes,
        ativo: row.ativo,
        criadoEm: row.criado_em,
        atualizadoEm: row.atualizado_em,
        fases: fasesCenario,
        talhoes: talhoesCenario,
      };
    });
  }

  private mapAmostra(row: AmostraRow): PontoAmostralModel {
    return {
      indice: row.indice_amostra,
      latitude: row.latitude,
      longitude: row.longitude,
      dataHoraColeta: row.data_hora_coleta,
      observacao: row.observacao,
    };
  }

  private agrupar<T, K>(itens: T[], chave: (item: T) => K): Map<K, T[]> {
    const mapa = new Map<K, T[]>();
    for (const item of itens) {
      const k = chave(item);
      const lista = mapa.get(k);
      if (lista) {
        lista.push(item);
      } else {
        mapa.set(k, [item]);
      }
    }
    return mapa;
  }
}
