import { Injectable, UseGuards } from '@nestjs/common';
import { Resource, Tool } from '@nestjs/mcp';
import { z } from 'zod';
import { ApiKeyGuard } from '../common/apikey.guard.js';
import { Public } from '../common/public.decorator.js';
import { TariffService } from '../modules/tariffs/tariff.service.js';

// Read-only MCP tools over the tariff catalog. Guards run per tool call, so the
// auth decorators live here (not only on the MCP controller): session AuthGuard
// is skipped via @Public(), ApiKeyGuard (bearer MCP_API_KEY) applies instead.
@Injectable()
@Public()
@UseGuards(ApiKeyGuard)
export class TariffsTools {
  constructor(private readonly tariffs: TariffService) {}

  @Tool({
    name: 'list_tariffs',
    description: 'List the SCTO CFE tariff catalog: residential tarifas (1A-1F, DAC) with progressive energy blocks (basico/intermedio_bajo/intermedio_alto/excedente) per season, DAC thresholds, and the seed validity date.',
    inputSchema: z.object({}),
  })
  listTariffs() {
    return this.tariffs.listTarifas();
  }

  @Tool({
    name: 'list_regions',
    description: 'List seeded CFE regions (estado/ciudad) with assigned tarifa, Horas Solar Pico (hsp) and summer season window.',
    inputSchema: z.object({}),
  })
  listRegions() {
    return this.tariffs.listRegiones();
  }

  @Tool({
    name: 'get_tramos',
    description: 'Get the progressive energy blocks (tramos) for one tarifa and season. Season defaults to fuera_verano.',
    inputSchema: z.object({
      tarifaClave: z.enum(['1A', '1B', '1C', '1D', '1E', '1F', 'DAC']).describe('Tarifa code, e.g. 1F or DAC'),
      temporada: z.enum(['verano', 'fuera_verano']).optional(),
    }),
  })
  getTramos({ tarifaClave, temporada }: { tarifaClave: string; temporada?: 'verano' | 'fuera_verano' }) {
    const t = this.tariffs.tramos(tarifaClave, temporada ?? 'fuera_verano');
    if (!t) throw new Error(`No encontramos la tarifa ${tarifaClave}`);
    return t;
  }

  @Resource({ uri: 'tariffs://catalog', mimeType: 'application/json' })
  catalog() {
    return this.tariffs.listTarifas();
  }
}
