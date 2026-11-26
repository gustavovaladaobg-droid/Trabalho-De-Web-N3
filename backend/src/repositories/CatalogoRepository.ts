import { Injectable } from '@nestjs/common';
import { DatabaseConnection } from '../config/DatabaseConnection';
import { AreaExperimentalModel, CulturaModel, PragaModel, UsuarioModel } from '../models/DomainModels';

interface CulturaRow {
  id: string;
  nome: string;
  nome_cientifico: string;
  familia: string;
  descricao: string;
  imagem: string;
}

interface PragaRow {
  id: string;
  cultura_id: string;
  nome_comum: string;
  nome_cientifico: string;
  ordem: string | null;
  fase_critica_tipica: string | null;
  descricao: string;
  imagem: string;
}

interface AreaRow {
  id: string;
  nome: string;
  nome_curto: string;
  descricao: string;
  dms_lat: string;
  dms_lng: string;
  latitude: number;
  longitude: number;
}

interface UsuarioRow {
  id: number;
  nome: string;
  email: string;
  crea_registro: string | null;
  instituicao: string;
  cargo: string;
  criado_em: string;
}

/** Consultas parametrizadas sobre culturas, pragas, áreas experimentais e usuários. */
@Injectable()
export class CatalogoRepository {
  constructor(private readonly db: DatabaseConnection) {}

  async listarCulturasComPragas(): Promise<CulturaModel[]> {
    const [culturas, pragas] = await Promise.all([
      this.db.query<CulturaRow>(
        `SELECT id, nome, nome_cientifico, familia, descricao, imagem
           FROM culturas
          ORDER BY nome`,
      ),
      this.db.query<PragaRow>(
        `SELECT id, cultura_id, nome_comum, nome_cientifico, ordem, fase_critica_tipica, descricao, imagem
           FROM pragas
          ORDER BY nome_comum`,
      ),
    ]);

    const pragasPorCultura = new Map<string, PragaModel[]>();
    for (const row of pragas.rows) {
      const lista = pragasPorCultura.get(row.cultura_id) ?? [];
      lista.push(this.mapPraga(row));
      pragasPorCultura.set(row.cultura_id, lista);
    }

    return culturas.rows.map((row) => {
      const lista = pragasPorCultura.get(row.id) ?? [];
      return { ...this.mapCultura(row), qtdPragas: lista.length, pragas: lista };
    });
  }

  async buscarCulturaPorId(id: string): Promise<CulturaModel | null> {
    const cultura = await this.db.query<CulturaRow>(
      `SELECT id, nome, nome_cientifico, familia, descricao, imagem FROM culturas WHERE id = $1`,
      [id],
    );
    if (cultura.rowCount === 0) {
      return null;
    }
    const pragas = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome_comum, nome_cientifico, ordem, fase_critica_tipica, descricao, imagem
         FROM pragas
        WHERE cultura_id = $1
        ORDER BY nome_comum`,
      [id],
    );
    const lista = pragas.rows.map((row) => this.mapPraga(row));
    return { ...this.mapCultura(cultura.rows[0]), qtdPragas: lista.length, pragas: lista };
  }

  async buscarPragaPorId(id: string): Promise<PragaModel | null> {
    const result = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome_comum, nome_cientifico, ordem, fase_critica_tipica, descricao, imagem
         FROM pragas
        WHERE id = $1`,
      [id],
    );
    return result.rowCount === 0 ? null : this.mapPraga(result.rows[0]);
  }

  async listarAreasExperimentais(): Promise<AreaExperimentalModel[]> {
    const result = await this.db.query<AreaRow>(
      `SELECT id, nome, nome_curto, descricao, dms_lat, dms_lng, latitude, longitude
         FROM areas_experimentais
        ORDER BY nome_curto`,
    );
    return result.rows.map((row) => this.mapArea(row));
  }

  async buscarAreaPorId(id: string): Promise<AreaExperimentalModel | null> {
    const result = await this.db.query<AreaRow>(
      `SELECT id, nome, nome_curto, descricao, dms_lat, dms_lng, latitude, longitude
         FROM areas_experimentais
        WHERE id = $1`,
      [id],
    );
    return result.rowCount === 0 ? null : this.mapArea(result.rows[0]);
  }

  async listarUsuarios(): Promise<UsuarioModel[]> {
    const result = await this.db.query<UsuarioRow>(
      `SELECT id, nome, email, crea_registro, instituicao, cargo,
              to_char(criado_em, 'YYYY-MM-DD"T"HH24:MI:SS') AS criado_em
         FROM usuarios
        ORDER BY id`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      nome: row.nome,
      email: row.email,
      creaRegistro: row.crea_registro,
      instituicao: row.instituicao,
      cargo: row.cargo,
      criadoEm: row.criado_em,
    }));
  }

  async buscarUsuarioIdPorNome(nome: string): Promise<number | null> {
    const result = await this.db.query<{ id: number }>(
      `SELECT id FROM usuarios WHERE lower(trim(nome)) = lower(trim($1)) ORDER BY id LIMIT 1`,
      [nome],
    );
    return result.rowCount === 0 ? null : result.rows[0].id;
  }

  private mapCultura(row: CulturaRow): Omit<CulturaModel, 'qtdPragas' | 'pragas'> {
    return {
      id: row.id,
      nome: row.nome,
      nomeCientifico: row.nome_cientifico,
      familia: row.familia,
      descricao: row.descricao,
      imagem: row.imagem,
    };
  }

  private mapPraga(row: PragaRow): PragaModel {
    return {
      id: row.id,
      culturaId: row.cultura_id,
      nomeComum: row.nome_comum,
      nomeCientifico: row.nome_cientifico,
      ordem: row.ordem,
      faseCriticaTipica: row.fase_critica_tipica,
      descricao: row.descricao,
      imagem: row.imagem,
      fasesSugeridas: [],
    };
  }

  private mapArea(row: AreaRow): AreaExperimentalModel {
    return {
      id: row.id,
      nome: row.nome,
      nomeCurto: row.nome_curto,
      descricao: row.descricao,
      dmsLat: row.dms_lat,
      dmsLng: row.dms_lng,
      latitude: row.latitude,
      longitude: row.longitude,
    };
  }
}
