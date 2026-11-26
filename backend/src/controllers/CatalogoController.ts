import { Controller, Get, Param } from '@nestjs/common';
import { CatalogoService } from '../services/CatalogoService';
import { AreaExperimentalModel, CulturaModel, PragaModel, UsuarioModel } from '../models/DomainModels';

/** Leitura dos catálogos agronômicos do PostgreSQL (/api/catalogo/*). */
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly service: CatalogoService) {}

  /** RF001: 8 culturas com as pragas aninhadas (e fases sugeridas de cada praga). */
  @Get('culturas')
  listarCulturas(): Promise<CulturaModel[]> {
    return this.service.listarCulturas();
  }

  @Get('culturas/:id')
  buscarCulturaPorId(@Param('id') id: string): Promise<CulturaModel> {
    return this.service.buscarCultura(id);
  }

  /** RF002: detalhes taxonômicos e fases sugeridas de uma praga. */
  @Get('pragas/:id')
  buscarPragaPorId(@Param('id') id: string): Promise<PragaModel> {
    return this.service.buscarPraga(id);
  }

  /** RF007: as 4 estações experimentais da UniRV. */
  @Get('areas-unirv')
  listarAreasUnirv(): Promise<AreaExperimentalModel[]> {
    return this.service.listarAreasUnirv();
  }

  @Get('usuarios')
  listarUsuarios(): Promise<UsuarioModel[]> {
    return this.service.listarUsuarios();
  }
}
