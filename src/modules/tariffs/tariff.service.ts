import { Injectable } from '@nestjs/common';
import { REGIONES, SEED_VALIDITY, findRegion, getTramosSeed, getUmbralDac, listTarifasSeed, temporadaDe, type RegionSeed } from './tariffs.seed.js';
import type { Temporada } from '../../engine/tarifas.js';

// Tariff catalog reads. REST and MCP both call this.
// Reads the in-memory seed (mirror of sql/init/002_seed.sql); swap to DB queries when persistence lands.
@Injectable()
export class TariffService {
  catalogVersion() {
    return `seed_vigencia_${SEED_VALIDITY}`;
  }

  listTarifas() {
    return {
      catalogVersion: this.catalogVersion(),
      tarifas: listTarifasSeed().map((clave) => ({
        clave,
        umbralDacKwh: getUmbralDac(clave),
        tramos: { verano: getTramosSeed(clave, 'verano'), fuera_verano: getTramosSeed(clave, 'fuera_verano') },
      })),
    };
  }

  listRegiones(): { catalogVersion: string; regiones: RegionSeed[] } {
    return { catalogVersion: this.catalogVersion(), regiones: REGIONES };
  }

  tramos(clave: string, temporada: Temporada) {
    const tramos = getTramosSeed(clave, temporada);
    if (tramos.length === 0) return null;
    return { catalogVersion: this.catalogVersion(), tarifaClave: clave, temporada, tramos };
  }

  region(nombreOCiudad: string) {
    return findRegion(nombreOCiudad);
  }

  temporadaForRegion(nombreOCiudad: string, mes?: number) {
    const reg = findRegion(nombreOCiudad);
    return reg ? temporadaDe(reg, mes) : null;
  }
}
