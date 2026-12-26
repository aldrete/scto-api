import { Injectable } from '@nestjs/common';
import {
  calcularRecibo, calcularSemaforo, dimensionarSistema, estimarConsumo,
  promedioMensualDac, simularSolar, type Ciclo, type Temporada, type TramoDef,
} from '../../engine/tarifas.js';
import { getTramosSeed, getUmbralDac, temporadaDe } from '../tariffs/tariffs.seed.js';
import { TariffService } from '../tariffs/tariff.service.js';

const r2 = (n: number) => Math.round(n * 100) / 100;

// Facade over the pure engine (src/engine/tarifas.ts). REST and MCP both call this.
@Injectable()
export class SimulationService {
  constructor(private readonly tariffs: TariffService) {}

  // Recibo residencial por tramos. temporada default: 'fuera_verano'.
  billResidential(input: { tarifaClave: string; consumoKwh?: number; temporada?: Temporada; montoUltimoRecibo?: number }) {
    const temporada = input.temporada ?? 'fuera_verano';
    const tramos = this.tramosOf(input.tarifaClave, temporada);
    let consumo = Math.max(0, input.consumoKwh ?? 0);
    if (consumo <= 0 && (input.montoUltimoRecibo ?? 0) > 0) consumo = estimarConsumo(input.montoUltimoRecibo!, tramos);
    const recibo = calcularRecibo(consumo, tramos);
    const enDac = input.tarifaClave === 'DAC';
    const umbral = getUmbralDac(input.tarifaClave);
    const semaforo = umbral
      ? calcularSemaforo({
          estaEnDac: enDac,
          promedioKwh: consumo, // single-cycle estimate; the real promedio needs receipt history (semaforo endpoint)
          umbralKwh: umbral,
          consumoActualKwh: consumo,
          tramos,
        })
      : null;
    return {
      catalogVersion: this.tariffs.catalogVersion(),
      tarifaClave: input.tarifaClave,
      temporada,
      consumoKwh: r2(consumo),
      porTramo: recibo.porTramo,
      totalMxn: r2(recibo.totalMxn),
      ...(semaforo ? { semaforo } : {}),
    };
  }

  // Semáforo de consumo con promedio móvil real (últimos 4 ciclos bimestrales).
  semaforo(input: { tarifaClave: string; ciclos: Ciclo[]; consumoActualKwh?: number; temporada?: Temporada }) {
    const temporada = input.temporada ?? 'fuera_verano';
    const tramos = this.tramosOf(input.tarifaClave, temporada);
    const enDac = input.tarifaClave === 'DAC';
    const umbral = getUmbralDac(input.tarifaClave);
    if (!umbral) throw new Error(`No hay umbral DAC para ${input.tarifaClave}`);
    const promedio = promedioMensualDac(input.ciclos);
    const consumoActual = input.consumoActualKwh ?? input.ciclos[input.ciclos.length - 1]?.consumoKwh ?? 0;
    return {
      catalogVersion: this.tariffs.catalogVersion(),
      tarifaClave: input.tarifaClave,
      ...calcularSemaforo({ estaEnDac: enDac, promedioKwh: promedio, umbralKwh: umbral, consumoActualKwh: consumoActual, tramos }),
    };
  }

  // Solar ROI: needs hsp (or a region name) and average $/kWh (computed from the tarifa if omitted).
  solar(input: { consumoMensualKwh: number; hsp?: number; region?: string; temporada?: Temporada; paneles?: number; precioPromedioKwh?: number }) {
    let hsp = input.hsp;
    let estadoCiudad = '';
    let temporada = input.temporada;
    let precioPromedio = input.precioPromedioKwh ?? 0;
    if (input.region) {
      const reg = this.tariffs.region(input.region);
      if (!reg) throw new Error(`Región no encontrada: ${input.region}`);
      hsp = hsp ?? reg.hsp;
      estadoCiudad = `${reg.ciudad}, ${reg.estado}`;
      temporada = temporada ?? temporadaDe(reg);
      if (!precioPromedio) {
        const tramos = getTramosSeed(reg.tarifaClave, temporada!);
        precioPromedio = tramos.length ? calcularRecibo(input.consumoMensualKwh, tramos).totalMxn / input.consumoMensualKwh : 3.0;
      }
    }
    if (!(hsp! > 0)) throw new Error('Necesitamos hsp (Horas Solar Pico) o una region válida');
    precioPromedio = precioPromedio || 3.0;
    const dim = dimensionarSistema({ consumoMensualKwh: input.consumoMensualKwh, hsp: hsp! });
    const solar = simularSolar({
      consumoMensualKwh: input.consumoMensualKwh,
      hsp: hsp!,
      precioPromedioKwh: precioPromedio,
      paneles: input.paneles ?? dim.paneles,
    });
    return { catalogVersion: this.tariffs.catalogVersion(), estadoCiudad, hsp, temporada, precioPromedioKwh: r2(precioPromedio), sugerido: dim, ...solar };
  }

  compare(input: { tarifaClave: string; consumoKwh: number; temporada?: Temporada; region?: string }) {
    const bill = this.billResidential(input);
    const solar = (() => {
      try {
        return this.solar({ consumoMensualKwh: bill.consumoKwh, region: input.region, temporada: input.temporada });
      } catch {
        return null; // no hsp/region available — bill-only comparison
      }
    })();
    return { bill, solar, messageEs: 'Comparación recibo actual vs sistema solar sugerido (medición neta 1:1 por ciclo)' };
  }

  private tramosOf(clave: string, temporada: Temporada): TramoDef[] {
    const tramos = getTramosSeed(clave, temporada);
    if (tramos.length === 0) throw new Error(`No encontramos los precios de la tarifa ${clave} (${temporada})`);
    return tramos;
  }
}
