import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import { CenarioService } from '../services/CenarioService';
import { ParametroInteiroPipe } from '../pipes/ParametroInteiroPipe';
import { ApiException, CenarioAnaliticoModel } from '../models/DomainModels';
import { CriarCenarioDto } from '../dto/CriarCenarioDto';
import { AtualizarCenarioMetadadosDto } from '../dto/AtualizarCenarioMetadadosDto';
import { SincronizarColetaDto } from '../dto/SincronizarColetaDto';
import { AtualizarCelulaContagemDto, AtualizarCoordenadaAmostraDto, MoverRegiaoTalhaoDto } from '../dto/OperacoesTalhaoDto';

/** Endpoints REST dos cenários analíticos (/api/cenarios/*). */
@Controller('cenarios')
export class CenarioController {
  constructor(private readonly service: CenarioService) {}

  /** RF004: todos os cenários com fases, talhões, amostras, contagens e resumo analítico. */
  @Get()
  listarCenarios(): Promise<CenarioAnaliticoModel[]> {
    return this.service.listarCenarios();
  }

  /** Cenário específico com o cálculo ecológico completo (LifeTableMathEngine). */
  @Get(':id')
  buscarCenario(@Param('id') id: string) {
    return this.service.buscarCenario(id);
  }

  /** RF003: cria o cenário com T talhões × A amostras (dados experimentais ou planilha zerada). */
  @Post()
  criarCenario(@Body() dto: CriarCenarioDto): Promise<CenarioAnaliticoModel> {
    return this.service.criarNovoCenario(dto);
  }

  /** RF005 / RN007: nome, responsável, data/hora e observações. */
  @Put(':id')
  atualizarMetadados(@Param('id') id: string, @Body() dto: AtualizarCenarioMetadadosDto): Promise<CenarioAnaliticoModel> {
    if ([dto.nome, dto.usuarioNome, dto.criadoEm, dto.observacoes].every((valor) => valor === undefined)) {
      throw ApiException.badRequest('Informe ao menos um campo: nome, usuarioNome, criadoEm ou observacoes.');
    }
    return this.service.atualizarMetadados(id, dto);
  }

  /** RN003: ativa o cenário escolhido em "Abrir Coleta" (os demais ficam inativos). */
  @Patch(':id/ativar')
  ativarCenario(@Param('id') id: string): Promise<CenarioAnaliticoModel> {
    return this.service.ativarCenario(id);
  }

  /** RF006 / RF009: persiste fases, talhões, amostras e contagens em uma transação. */
  @Put(':id/coleta')
  sincronizarColeta(@Param('id') id: string, @Body() dto: SincronizarColetaDto): Promise<CenarioAnaliticoModel> {
    return this.service.sincronizarColeta(id, {
      numAmostrasPorTalhao: dto.numAmostrasPorTalhao,
      fases: dto.fases.map((f) => ({ codigo: f.codigo, label: f.label?.trim() || f.codigo })),
      talhoes: dto.talhoes,
    });
  }

  /** RN014: atualiza em tempo real a contagem de 1 amostra/fase. */
  @Patch(':id/talhoes/:num/contagem')
  atualizarCelulaContagem(
    @Param('id') id: string,
    @Param('num', new ParametroInteiroPipe(1, 100)) num: number,
    @Body() dto: AtualizarCelulaContagemDto,
  ) {
    return this.service.atualizarCelulaContagem(id, num, dto);
  }

  /** RF008 / RN012: translada as amostras do talhão para a coordenada clicada (ou estação UniRV). */
  @Post(':id/talhoes/:num/mover-regiao')
  @HttpCode(HttpStatus.OK)
  moverRegiaoTalhao(
    @Param('id') id: string,
    @Param('num', new ParametroInteiroPipe(1, 100)) num: number,
    @Body() dto: MoverRegiaoTalhaoDto,
  ): Promise<CenarioAnaliticoModel> {
    const destino = dto.areaExperimentalId
      ? { areaExperimentalId: dto.areaExperimentalId }
      : { latitude: dto.latitude, longitude: dto.longitude };
    return this.service.moverRegiaoDoTalhao(id, num, destino);
  }

  /** RF008: ajuste fino da latitude/longitude de uma amostra (A1..An). */
  @Patch(':id/talhoes/:num/amostras/:indice')
  atualizarCoordenadaAmostra(
    @Param('id') id: string,
    @Param('num', new ParametroInteiroPipe(1, 100)) num: number,
    @Param('indice', new ParametroInteiroPipe(0, 99)) indice: number,
    @Body() dto: AtualizarCoordenadaAmostraDto,
  ): Promise<CenarioAnaliticoModel> {
    return this.service.atualizarCoordenadaAmostra(id, num, indice, dto);
  }

  /** RN005: clona metadados, fases, talhões, amostras e contagens em uma transação. */
  @Post(':id/duplicar')
  duplicarCenario(@Param('id') id: string): Promise<CenarioAnaliticoModel> {
    return this.service.duplicarCenario(id);
  }

  /** RN006: exclusão em cascata, bloqueada quando resta apenas 1 cenário. */
  @Delete(':id')
  excluirCenario(@Param('id') id: string) {
    return this.service.excluirCenario(id);
  }
}
