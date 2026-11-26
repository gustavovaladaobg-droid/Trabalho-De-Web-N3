import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  AmostraEstruturaDTO,
  AtualizarContagensTalhaoDTO,
  ContagensPorFase,
  FaseEstruturaDTO,
  TalhaoEstruturaDTO,
} from '../models/DomainModels';
import { Aparar, CODIGO_FASE, LIMITES, VazioParaNulo } from './validacao';

export class FaseEstruturaDto implements FaseEstruturaDTO {
  @Aparar()
  @Matches(CODIGO_FASE, { message: 'Código de fase inválido: use letras e números (até 20), ex.: Ov, N1, L3, Pu, Ad.' })
  @IsString({ message: 'codigo da fase deve ser texto.' })
  codigo!: string;

  @Aparar()
  @IsOptional()
  @MaxLength(60, { message: 'O rótulo da fase aceita até 60 caracteres.' })
  @IsString({ message: 'label da fase deve ser texto.' })
  label!: string;
}

export class AmostraEstruturaDto implements AmostraEstruturaDTO {
  @Max(99, { message: '$property deve ser menor ou igual a $constraint1.' })
  @Min(0, { message: '$property deve ser maior ou igual a $constraint1.' })
  @IsInt({ message: 'indice da amostra deve ser inteiro.' })
  indice!: number;

  @Max(90, { message: 'latitude deve estar entre -90 e 90.' })
  @Min(-90, { message: 'latitude deve estar entre -90 e 90.' })
  @IsNumber({}, { message: 'latitude deve ser numérica.' })
  latitude!: number;

  @Max(180, { message: 'longitude deve estar entre -180 e 180.' })
  @Min(-180, { message: 'longitude deve estar entre -180 e 180.' })
  @IsNumber({}, { message: 'longitude deve ser numérica.' })
  longitude!: number;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(40, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: '$property deve ser texto.' })
  dataHoraColeta?: string | null;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(255, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: '$property deve ser texto.' })
  observacao?: string | null;
}

export class TalhaoEstruturaDto implements TalhaoEstruturaDTO {
  @IsOptional()
  @Min(1, { message: '$property deve ser maior ou igual a $constraint1.' })
  @IsInt({ message: 'numero do talhão deve ser inteiro.' })
  numero?: number;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(100, { message: 'O nome do talhão aceita até 100 caracteres.' })
  @IsString({ message: '$property deve ser texto.' })
  nome?: string;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(50, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: '$property deve ser texto.' })
  areaExperimentalId?: string | null;

  @IsOptional()
  @Type(() => AmostraEstruturaDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(LIMITES.amostras.max, { message: '$property aceita no máximo $constraint1 itens.' })
  @IsArray({ message: 'amostras deve ser uma lista.' })
  amostras?: AmostraEstruturaDto[];

  /** Mapa código da fase -> contagens por amostra (validado no CenarioService). */
  @IsOptional()
  @IsObject({ message: 'contagens deve ser um objeto { códigoFase: [valores] }.' })
  contagens?: ContagensPorFase;
}

/** PUT /api/cenarios/:id/coleta: sincronização estrutural (fases, talhões, amostras e contagens). */
export class SincronizarColetaDto implements AtualizarContagensTalhaoDTO {
  @Max(LIMITES.amostras.max, { message: 'numAmostrasPorTalhao aceita no máximo 100 amostras.' })
  @Min(LIMITES.amostras.min, { message: 'Cada talhão precisa de pelo menos 1 amostra.' })
  @IsInt({ message: 'numAmostrasPorTalhao deve ser inteiro.' })
  numAmostrasPorTalhao!: number;

  @Type(() => FaseEstruturaDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(LIMITES.fases.max, { message: 'O ciclo aceita no máximo 20 fases.' })
  @ArrayMinSize(LIMITES.fases.min, { message: 'O ciclo precisa de pelo menos 2 fases (inicial e adulta).' })
  @IsArray({ message: 'fases deve ser uma lista.' })
  fases!: FaseEstruturaDto[];

  @Type(() => TalhaoEstruturaDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(LIMITES.talhoesColeta.max, { message: 'O cenário aceita no máximo 100 talhões.' })
  @ArrayMinSize(LIMITES.talhoesColeta.min, { message: 'O cenário precisa de no mínimo 2 talhões.' })
  @IsArray({ message: 'talhoes deve ser uma lista.' })
  talhoes!: TalhaoEstruturaDto[];
}
