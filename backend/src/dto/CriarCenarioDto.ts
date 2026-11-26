import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CriarCenarioDTO } from '../models/DomainModels';
import { Aparar, LIMITES, VazioParaNulo } from './validacao';

/** POST /api/cenarios: assistente de 3 etapas (cultura, praga e dimensionamento). */
export class CriarCenarioDto implements CriarCenarioDTO {
  @Aparar()
  @MaxLength(220, { message: 'nome aceita até 220 caracteres.' })
  @IsNotEmpty({ message: 'Informe o nome do cenário analítico.' })
  @IsString({ message: 'nome deve ser texto.' })
  nome!: string;

  @Aparar()
  @MaxLength(150, { message: 'usuarioNome aceita até 150 caracteres.' })
  @IsNotEmpty({ message: 'Informe o usuário / agrônomo responsável.' })
  @IsString({ message: 'usuarioNome deve ser texto.' })
  usuarioNome!: string;

  @Aparar()
  @MaxLength(50, { message: '$property aceita até $constraint1 caracteres.' })
  @IsNotEmpty({ message: 'Informe a cultura (culturaId).' })
  @IsString({ message: 'culturaId deve ser texto.' })
  culturaId!: string;

  @Aparar()
  @MaxLength(80, { message: '$property aceita até $constraint1 caracteres.' })
  @IsNotEmpty({ message: 'Informe a praga-alvo (pragaId).' })
  @IsString({ message: 'pragaId deve ser texto.' })
  pragaId!: string;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(50, { message: '$property aceita até $constraint1 caracteres.' })
  @IsString({ message: 'areaExperimentalId deve ser texto.' })
  areaExperimentalId?: string | null;

  @Max(LIMITES.talhoesCriacao.max, { message: 'numTalhoes aceita no máximo 50 talhões.' })
  @Min(LIMITES.talhoesCriacao.min, { message: 'O cenário precisa de pelo menos 2 talhões (regressão estatística).' })
  @IsInt({ message: 'numTalhoes deve ser um número inteiro.' })
  numTalhoes!: number;

  @Max(LIMITES.amostras.max, { message: 'numAmostrasPorTalhao aceita no máximo 100 amostras.' })
  @Min(LIMITES.amostras.min, { message: 'Cada talhão precisa de pelo menos 1 amostra.' })
  @IsInt({ message: 'numAmostrasPorTalhao deve ser um número inteiro.' })
  numAmostrasPorTalhao!: number;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(4000, { message: 'observacoes aceita até 4000 caracteres.' })
  @IsString({ message: 'observacoes deve ser texto.' })
  observacoes?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'gerarDadosDemo deve ser booleano.' })
  gerarDadosDemo: boolean = true;
}
