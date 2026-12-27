import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Public } from '../../common/public.decorator.js';
import { z } from 'zod';
import { parseBody } from '../../common/zod.util.js';
import { MarketplaceService } from './marketplace.service.js';

const cotizacionSchema = z.object({
  instaladorId: z.number().int().positive(),
  hogarId: z.number().int().positive().optional(),
  contexto: z.object({
    estado: z.string().max(60).optional(),
    ciudad: z.string().max(60).optional(),
    tarifaClave: z.string().max(8).optional(),
    consumoKwhUltimo: z.number().nonnegative().optional(),
    hsp: z.number().nonnegative().optional(),
  }).default({}),
});

// Read-only marketplace: verified installers + 1-click quote requests.
@Controller('instaladores')
export class MarketplaceController {
  constructor(private readonly market: MarketplaceService) {}

  @Public()
  @Get()
  list(@Query('estado') estado?: string) {
    return this.market.list(estado);
  }

  @Public()
  @Post('cotizaciones')
  cotizacion(@Body() body: unknown) {
    const v = parseBody(cotizacionSchema, body);
    return this.market.pedirCotizacion({
      instaladorId: v.instaladorId,
      tenantId: v.hogarId ?? 0,
      contexto: v.contexto,
    });
  }
}
