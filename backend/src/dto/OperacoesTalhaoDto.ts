import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import {
  AtualizarCelulaContagemDTO,
  AtualizarCoordenadaAmostraDTO,
  MoverRegiaoTalhaoDTO,
} from '../models/DomainModels';
import { Aparar } from './validacao';

/** PATCH /api/cenarios/:id/talhoes/:num/contagem: 1 célula (amostra × fase). */
export class AtualizarCelulaContagemDto implements AtualizarCelulaContagemDTO {
  @Aparar()
  @MaxLength(20, { message: '$property aceita até $constraint1 caracteres.' })
  @IsNotEmpty({ message: 'Informe codigoFase.' })
  @IsString({ message: 'codigoFase deve ser texto.' })
  codigoFase!: string;

  @Max(99, { message: 'indiceAmostra deve ser menor ou igual a 99.' })
  @Min(0, { message: 'indiceAmostra deve ser maior ou igual a 0.' })
  @IsInt({ message: 'indiceAmostra deve ser inteiro.' })
  indiceAmostra!: number;

  @Max(1_000_000_000, { message: '$property excede o limite permitido.' })
  @Min(0, { message: 'quantidade não pode ser negativa (RN009).' })
  @IsInt({ message: 'quantidade deve ser um número inteiro (RN009).' })
  quantidade!: number;
}

/** POST /api/cenarios/:id/talhoes/:num/mover-regiao: coordenada clicada ou estação da UniRV. */
export class MoverRegiaoTalhaoDto implements MoverRegiaoTalhaoDTO {
  @ValidateIf((o: MoverRegiaoTalhaoDto) => !o.areaExperimentalId)
  @Max(90, { message: 'latitude deve estar entre -90 e 90.' })
  @Min(-90, { message: 'latitude deve estar entre -90 e 90.' })
  @IsNumber({}, { message: 'latitude deve ser numérica.' })
  latitude?: number;

  @ValidateIf((o: MoverRegiaoTalhaoDto) => !o.areaExperimentalId)
  @Max(180, { message: 'longitude deve estar entre -180 e 180.' })
  @Min(-180, { message: 'longitude deve estar entre -180 e 180.' })
  @IsNumber({}, { message: 'longitude deve ser numérica.' })
  longitude?: number;

  @Aparar()
  @IsOptional()
  @MaxLength(50, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: 'areaExperimentalId deve ser texto.' })
  areaExperimentalId?: string;
}

/** PATCH /api/cenarios/:id/talhoes/:num/amostras/:indice: ajuste fino de GPS. */
export class AtualizarCoordenadaAmostraDto implements AtualizarCoordenadaAmostraDTO {
  @Max(90, { message: 'latitude deve estar entre -90 e 90.' })
  @Min(-90, { message: 'latitude deve estar entre -90 e 90.' })
  @IsNumber({}, { message: 'latitude deve ser numérica.' })
  latitude!: number;

  @Max(180, { message: 'longitude deve estar entre -180 e 180.' })
  @Min(-180, { message: 'longitude deve estar entre -180 e 180.' })
  @IsNumber({}, { message: 'longitude deve ser numérica.' })
  longitude!: number;
}
