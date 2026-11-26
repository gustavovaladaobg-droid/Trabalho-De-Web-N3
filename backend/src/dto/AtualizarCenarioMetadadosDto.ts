import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AtualizarCenarioMetadadosDTO } from '../models/DomainModels';
import { Aparar, VazioParaNulo } from './validacao';

/** PUT /api/cenarios/:id: edição de nome, responsável, data/hora de criação e observações. */
export class AtualizarCenarioMetadadosDto implements AtualizarCenarioMetadadosDTO {
  @Aparar()
  @IsOptional()
  @MaxLength(220, { message: 'nome aceita até 220 caracteres.' })
  @IsNotEmpty({ message: 'O nome do cenário não pode ficar vazio.' })
  @IsString({ message: 'nome deve ser texto.' })
  nome?: string;

  @Aparar()
  @IsOptional()
  @MaxLength(150, { message: 'usuarioNome aceita até 150 caracteres.' })
  @IsNotEmpty({ message: 'O responsável não pode ficar vazio.' })
  @IsString({ message: 'usuarioNome deve ser texto.' })
  usuarioNome?: string;

  @Aparar()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/, { message: 'criadoEm deve seguir o formato AAAA-MM-DDTHH:MM.' })
  @IsString({ message: 'criadoEm deve ser texto.' })
  criadoEm?: string;

  @VazioParaNulo()
  @IsOptional()
  @MaxLength(4000, { message: 'observacoes aceita até 4000 caracteres.' })
  @IsString({ message: 'observacoes deve ser texto.' })
  observacoes?: string | null;
}
