import { Module } from '@nestjs/common';
import { CatalogoController } from '../controllers/CatalogoController';
import { CatalogoRepository } from '../repositories/CatalogoRepository';
import { CatalogoService } from '../services/CatalogoService';

/** Culturas, pragas, áreas experimentais da UniRV e usuários (/api/catalogo). */
@Module({
  controllers: [CatalogoController],
  providers: [CatalogoRepository, CatalogoService],
  exports: [CatalogoService],
})
export class CatalogoModule {}
