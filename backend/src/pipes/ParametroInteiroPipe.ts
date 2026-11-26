import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { ApiException } from '../models/DomainModels';

/** Converte e valida parâmetros de rota inteiros (ex.: :num do talhão, :indice da amostra). */
@Injectable()
export class ParametroInteiroPipe implements PipeTransform<string | number, number> {
  constructor(
    private readonly minimo = Number.MIN_SAFE_INTEGER,
    private readonly maximo = Number.MAX_SAFE_INTEGER,
  ) {}

  transform(valor: string | number, metadata: ArgumentMetadata): number {
    const nome = metadata.data ?? 'parâmetro';
    // O ValidationPipe global (transform: true) pode entregar o valor já convertido para number.
    const texto = typeof valor === 'number' ? (Number.isFinite(valor) ? String(valor) : '') : String(valor ?? '');
    if (!/^-?\d+$/.test(texto)) {
      throw ApiException.badRequest(`Parâmetro de rota "${nome}" deve ser um número inteiro.`);
    }
    const numero = Number.parseInt(texto, 10);
    if (numero < this.minimo || numero > this.maximo) {
      throw ApiException.badRequest(`Parâmetro de rota "${nome}" deve estar entre ${this.minimo} e ${this.maximo}.`, { valor: numero });
    }
    return numero;
  }
}
