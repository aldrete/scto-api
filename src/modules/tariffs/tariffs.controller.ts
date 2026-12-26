import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { Public } from '../../common/public.decorator.js';
import type { Temporada } from '../../engine/tarifas.js';
import { TariffService } from './tariff.service.js';

// Public read surface: tariff catalog is public data.
@Controller('tariffs')
export class TariffsController {
  constructor(private readonly tariffs: TariffService) {}

  @Public()
  @Get()
  list() {
    return this.tariffs.listTarifas();
  }

  @Public()
  @Get('regiones')
  regiones() {
    return this.tariffs.listRegiones();
  }

  @Public()
  @Get(':clave/tramos')
  tramos(@Param('clave') clave: string, @Query('temporada') temporada?: string) {
    const t: Temporada = temporada === 'verano' || temporada === 'fuera_verano' ? temporada : 'fuera_verano';
    const res = this.tariffs.tramos(clave, t);
    if (!res) throw new NotFoundException(`No encontramos la tarifa ${clave}`);
    return res;
  }
}
