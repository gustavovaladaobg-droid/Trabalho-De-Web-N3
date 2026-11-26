import { Injectable } from '@nestjs/common';
import { CatalogoRepository } from '../repositories/CatalogoRepository';
import {
  ApiException,
  AreaExperimentalModel,
  CulturaModel,
  FaseSugeridaModel,
  PragaModel,
  UsuarioModel,
} from '../models/DomainModels';

/**
 * Regras de negócio sobre os catálogos agronômicos (culturas, pragas, áreas da UniRV e usuários).
 * As fases sugeridas de cada praga são derivadas do tipo de metamorfose da ordem taxonômica
 * registrada no banco (coluna pragas.ordem).
 */
@Injectable()
export class CatalogoService {
  constructor(private readonly repo: CatalogoRepository) {}

  async listarCulturas(): Promise<CulturaModel[]> {
    const culturas = await this.repo.listarCulturasComPragas();
    return culturas.map((cultura) => ({ ...cultura, pragas: cultura.pragas.map((p) => this.enriquecerPraga(p)) }));
  }

  async buscarCultura(id: string): Promise<CulturaModel> {
    const cultura = await this.repo.buscarCulturaPorId(id);
    if (!cultura) {
      throw ApiException.notFound(`Cultura "${id}" não encontrada.`);
    }
    return { ...cultura, pragas: cultura.pragas.map((p) => this.enriquecerPraga(p)) };
  }

  async buscarPraga(id: string): Promise<PragaModel> {
    const praga = await this.repo.buscarPragaPorId(id);
    if (!praga) {
      throw ApiException.notFound(`Praga "${id}" não encontrada.`);
    }
    return this.enriquecerPraga(praga);
  }

  async listarAreasUnirv(): Promise<AreaExperimentalModel[]> {
    return this.repo.listarAreasExperimentais();
  }

  async buscarArea(id: string): Promise<AreaExperimentalModel> {
    const area = await this.repo.buscarAreaPorId(id);
    if (!area) {
      throw ApiException.badRequest(`Área experimental "${id}" não existe.`);
    }
    return area;
  }

  async listarUsuarios(): Promise<UsuarioModel[]> {
    return this.repo.listarUsuarios();
  }

  async resolverUsuarioId(nome: string): Promise<number | null> {
    return this.repo.buscarUsuarioIdPorNome(nome);
  }

  /**
   * Fases sugeridas para a Tabela de Vida conforme o tipo de desenvolvimento do inseto:
   * hemimetábolos (Ovo, Ninfas, Adulto), tisanópteros (com pré-pupa e pupa)
   * e holometábolos (Ovo, Larvas, Pupa, Adulto).
   */
  sugerirFases(praga: Pick<PragaModel, 'ordem'>): FaseSugeridaModel[] {
    const ordem = (praga.ordem ?? '').split(':')[0].trim().toLowerCase();
    const ovo = { codigo: 'Ov', label: 'Ovo (Ov)' };
    const adulto = { codigo: 'Ad', label: 'Adulto (Ad)' };
    const ninfas = (n: number) => Array.from({ length: n }, (_, i) => ({ codigo: `N${i + 1}`, label: `Ninfa ${i + 1} (N${i + 1})` }));
    const larvas = (n: number) => Array.from({ length: n }, (_, i) => ({ codigo: `L${i + 1}`, label: `Larva ${i + 1} (L${i + 1})` }));
    const pupa = { codigo: 'Pu', label: 'Pupa (Pu)' };

    switch (ordem) {
      case 'lepidoptera':
        return [ovo, ...larvas(4), pupa, adulto];
      case 'coleoptera':
      case 'diptera':
      case 'hymenoptera':
      case 'neuroptera':
        return [ovo, ...larvas(3), pupa, adulto];
      case 'thysanoptera':
        return [ovo, ...ninfas(2), { codigo: 'PP', label: 'Pré-pupa (PP)' }, pupa, adulto];
      default:
        return [ovo, ...ninfas(4), adulto];
    }
  }

  private enriquecerPraga(praga: PragaModel): PragaModel {
    return { ...praga, fasesSugeridas: this.sugerirFases(praga) };
  }
}
