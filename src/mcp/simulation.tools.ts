import { Injectable, UseGuards } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { z } from 'zod';
import { ApiKeyGuard } from '../common/apikey.guard.js';
import { Public } from '../common/public.decorator.js';
import { SimulationService } from '../modules/simulation/simulation.service.js';

const temporadaInput = z.enum(['verano', 'fuera_verano']).optional();

// Read-only simulation tools over the pure engine: deterministic, idempotent, no writes.
// Per-call guards: @Public() skips the session AuthGuard; ApiKeyGuard requires the bearer MCP key.
@Injectable()
@Public()
@UseGuards(ApiKeyGuard)
export class SimulationTools {
  constructor(private readonly sim: SimulationService) {}

  @Tool({
    name: 'simulate_recibo',
    description: 'Simulate a monthly CFE residential bill by progressive tramos (basico/intermedio_bajo/intermedio_alto/excedente) for a tarifa and kWh consumption (or reverse-estimate consumption from the bill amount). Returns breakdown and total in MXN, plus a consumption semaforo estimate.',
    inputSchema: z.object({
      tarifaClave: z.enum(['1A', '1B', '1C', '1D', '1E', '1F', 'DAC']).describe('Residential tarifa code'),
      consumoKwh: z.number().nonnegative().max(100000).optional().describe('Energy consumed this cycle, kWh'),
      montoUltimoRecibo: z.number().positive().max(1000000).optional().describe('If no consumoKwh: bill amount in MXN to estimate consumption from'),
      temporada: temporadaInput,
    }),
  })
  recibo(input: { tarifaClave: string; consumoKwh?: number; montoUltimoRecibo?: number; temporada?: 'verano' | 'fuera_verano' }) {
    return this.sim.billResidential(input);
  }

  @Tool({
    name: 'check_semaforo',
    description: 'Consumption traffic-light: red (in DAC or 12-month average above the DAC limit), yellow (paying excedente now, or within 15% of the limit), green (subsidized with margin). Uses the real rolling average from the last billing cycles (up to 4 bimestral = 12 months).',
    inputSchema: z.object({
      tarifaClave: z.enum(['1A', '1B', '1C', '1D', '1E', '1F']).describe('Base residential tarifa (not DAC)'),
      ciclos: z.array(z.object({
        consumoKwh: z.number().nonnegative(),
        esBimestral: z.boolean().optional().describe('true (default) = bimestral cycle (2 months)'),
      })).min(1).max(4).describe('Last billing cycles, oldest first'),
      consumoActualKwh: z.number().nonnegative().optional().describe('Override for the current cycle consumption'),
      temporada: temporadaInput,
    }),
  })
  semaforo(input: { tarifaClave: string; ciclos: { consumoKwh: number; esBimestral?: boolean }[]; consumoActualKwh?: number; temporada?: 'verano' | 'fuera_verano' }) {
    return this.sim.semaforo(input);
  }

  @Tool({
    name: 'solar_roi',
    description: 'Solar system estimate and 25-year ROI under NETMED (1:1 netting per cycle, 5%/yr tariff escalation, 0.5%/yr panel degradation). Needs monthly consumption and hsp (or a region name from the seed). Suggests panel count if omitted.',
    inputSchema: z.object({
      consumoMensualKwh: z.number().positive().max(100000).describe('Average monthly consumption, kWh'),
      hsp: z.number().positive().max(12).optional().describe('Peak sun hours; taken from the region if omitted'),
      region: z.string().min(1).max(120).optional().describe('Estado or ciudad from list_regions'),
      temporada: temporadaInput,
      paneles: z.number().int().positive().max(1000).optional().describe('Panel count; sized automatically if omitted'),
      precioPromedioKwh: z.number().positive().max(100).optional().describe('Average MXN/kWh; computed from the region tarifa if omitted'),
    }),
  })
  solar(input: { consumoMensualKwh: number; hsp?: number; region?: string; temporada?: 'verano' | 'fuera_verano'; paneles?: number; precioPromedioKwh?: number }) {
    return this.sim.solar(input);
  }

  @Tool({
    name: 'compare_scenarios',
    description: 'One-shot comparison: current bill (by tramos) plus DAC risk signal, and — when a region is given — the suggested solar system and its 25-year savings.',
    inputSchema: z.object({
      tarifaClave: z.enum(['1A', '1B', '1C', '1D', '1E', '1F', 'DAC']),
      consumoKwh: z.number().positive().max(100000).describe('Current cycle consumption, kWh'),
      temporada: temporadaInput,
      region: z.string().min(1).max(120).optional().describe('Region for the solar side of the comparison'),
    }),
  })
  compare(input: { tarifaClave: string; consumoKwh: number; temporada?: 'verano' | 'fuera_verano'; region?: string }) {
    return this.sim.compare(input);
  }
}
