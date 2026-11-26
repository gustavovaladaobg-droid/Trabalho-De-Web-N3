import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FaseEstruturaDto } from './SincronizarColetaDto';
import { Aparar } from './validacao';

export class TalhaoAnaliseDto {
  @IsOptional()
  @Min(1, { message: '$property deve ser maior ou igual a $constraint1.' })
  @IsInt({ message: 'numero do talhão deve ser inteiro.' })
  numero?: number;

  @IsOptional()
  @MaxLength(100, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: '$property deve ser texto.' })
  nome?: string;

  @IsObject({ message: 'contagens deve ser um objeto { códigoFase: [valores] }.' })
  contagens!: Record<string, unknown>;
}

/** POST /api/analise/calcular: payload de fases e talhões ou o id de um cenário salvo. */
export class CalcularAnaliseDto {
  @Aparar()
  @IsOptional()
  @MaxLength(60, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: '$property deve ser texto.' })
  cenarioId?: string;

  @IsOptional()
  @IsBoolean({ message: 'usarPlanilha100rx deve ser booleano.' })
  usarPlanilha100rx?: boolean;

  @ValidateIf((o: CalcularAnaliseDto) => !o.cenarioId)
  @Type(() => FaseEstruturaDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(20, { message: '$property aceita no máximo $constraint1 itens.' })
  @ArrayMinSize(2, { message: 'Informe pelo menos 2 fases.' })
  @IsArray({ message: 'Informe fases (lista) ou cenarioId.' })
  fases?: FaseEstruturaDto[];

  @ValidateIf((o: CalcularAnaliseDto) => !o.cenarioId)
  @Type(() => TalhaoAnaliseDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(100, { message: '$property aceita no máximo $constraint1 itens.' })
  @ArrayMinSize(1, { message: 'Informe pelo menos 1 talhão.' })
  @IsArray({ message: 'Informe talhoes (lista) ou cenarioId.' })
  talhoes?: TalhaoAnaliseDto[];
}
