import { Body, Controller, Post } from '@nestjs/common';
import { Public } from '../../common/public.decorator.js';
import { z } from 'zod';
import { parseBody } from '../../common/zod.util.js';
import { SimulationService } from './simulation.service.js';

const reciboSchema = z.object({
  tarifaClave: z.enum(['1A', '1B', '1C', '1D', '1E', '1F', 'DAC']),
  consumoKwh: z.number().nonnegative().max(100000).optional(),
  montoUltimoRecibo: z.number().positive().max(1000000).optional(),
  temporada: z.enum(['verano', 'fuera_verano']).optional(),
}).refine((v) => (v.consumoKwh ?? 0) > 0 || (v.montoUltimoRecibo ?? 0) > 0, {
  message: 'consumoKwh o montoUltimoRecibo son obligatorios',
});

const semaforoSchema = z.object({
  tarifaClave: z.enum(['1A', '1B', '1C', '1D', '1E', '1F']),
  ciclos: z.array(z.object({
    consumoKwh: z.number().nonnegative().max(100000),
    esBimestral: z.boolean().optional(),
  })).min(1).max(4),
  consumoActualKwh: z.number().nonnegative().max(100000).optional(),
  temporada: z.enum(['verano', 'fuera_verano']).optional(),
});

const solarSchema = z.object({
  consumoMensualKwh: z.number().positive().max(100000),
  hsp: z.number().positive().max(12).optional(),
  region: z.string().min(1).max(120).optional(),
  temporada: z.enum(['verano', 'fuera_verano']).optional(),
  paneles: z.number().int().positive().max(1000).optional(),
  precioPromedioKwh: z.number().positive().max(100).optional(),
});

const compareSchema = reciboSchema.extend({
  region: z.string().min(1).max(120).optional(),
}).refine((v) => (v.consumoKwh ?? 0) > 0, { message: 'consumoKwh es obligatorio para compare' });

// Public read surface: deterministic simulations on public tariff data.
@Controller('simulate')
export class SimulationController {
  constructor(private readonly sim: SimulationService) {}

  @Public()
  @Post('recibo')
  recibo(@Body() body: unknown) {
    return this.sim.billResidential(parseBody(reciboSchema, body));
  }

  @Public()
  @Post('semaforo')
  semaforo(@Body() body: unknown) {
    return this.sim.semaforo(parseBody(semaforoSchema, body));
  }

  @Public()
  @Post('solar')
  solar(@Body() body: unknown) {
    return this.sim.solar(parseBody(solarSchema, body));
  }

  @Public()
  @Post('compare')
  compare(@Body() body: unknown) {
    const { tarifaClave, consumoKwh, temporada, region } = parseBody(compareSchema, body);
    return this.sim.compare({ tarifaClave, consumoKwh: consumoKwh as number, temporada, region });
  }
}
