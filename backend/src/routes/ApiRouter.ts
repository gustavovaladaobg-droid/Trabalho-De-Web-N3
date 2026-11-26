import { Module } from '@nestjs/common';
import { AnaliseModule } from '../modules/analise.module';
import { CatalogoModule } from '../modules/catalogo.module';
import { CenarioModule } from '../modules/cenario.module';
import { InfraModule } from '../modules/infra.module';

/**
 * ApiRouter: compõe os módulos de rotas da API. Cada controller declara seus endpoints e o
 * AppServer aplica o prefixo global /api (ex.: GET /api/catalogo/culturas).
 *
 *   Repositories -> Services -> Controllers  (injeção de dependência do NestJS)
 */
@Module({
  imports: [InfraModule, CatalogoModule, CenarioModule, AnaliseModule],
})
export class ApiRouterModule {}
