// Tariff seed mirroring api/sql/init/002_seed.sql (2026-01-01 validity).
// Same numbers, same shapes as the DB seed — keep both in sync until the
// services read tramos from the DB (then this file becomes the fallback only).
import type { Temporada, TramoDef } from '../../engine/tarifas.js';

export const SEED_VALIDITY = '2026-01-01';

export type TarifaClave = '1A' | '1B' | '1C' | '1D' | '1E' | '1F' | 'DAC';

const T = (limiteKwh: number, precioMxn: number, tramo: TramoDef['tramo']): TramoDef => ({ tramo, limiteKwh, precioMxn });

// Progressive blocks: limiteKwh is the accumulated limit; excedente is open-ended.
const tramos: Record<TarifaClave, Record<Temporada, TramoDef[]>> = {
  '1A': {
    verano: [T(250, 0.987, 'basico'), T(325, 1.245, 'intermedio_bajo'), T(450, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
    fuera_verano: [T(75, 0.987, 'basico'), T(175, 1.245, 'intermedio_bajo'), T(300, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
  },
  '1B': {
    verano: [T(300, 0.987, 'basico'), T(375, 1.245, 'intermedio_bajo'), T(500, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
    fuera_verano: [T(75, 0.987, 'basico'), T(175, 1.245, 'intermedio_bajo'), T(300, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
  },
  '1C': {
    verano: [T(400, 0.987, 'basico'), T(450, 1.245, 'intermedio_bajo'), T(575, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
    fuera_verano: [T(100, 0.987, 'basico'), T(225, 1.245, 'intermedio_bajo'), T(450, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
  },
  '1D': {
    verano: [T(400, 0.987, 'basico'), T(500, 1.245, 'intermedio_bajo'), T(625, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
    fuera_verano: [T(100, 0.987, 'basico'), T(225, 1.245, 'intermedio_bajo'), T(450, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
  },
  '1E': {
    verano: [T(400, 0.987, 'basico'), T(500, 1.245, 'intermedio_bajo'), T(625, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
    fuera_verano: [T(100, 0.987, 'basico'), T(225, 1.245, 'intermedio_bajo'), T(450, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
  },
  '1F': {
    verano: [T(400, 0.987, 'basico'), T(500, 1.245, 'intermedio_bajo'), T(650, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
    fuera_verano: [T(100, 0.987, 'basico'), T(225, 1.245, 'intermedio_bajo'), T(450, 3.296, 'intermedio_alto'), T(999999, 4.4, 'excedente')],
  },
  DAC: {
    verano: [T(999999, 6.625, 'excedente')],
    fuera_verano: [T(999999, 6.625, 'excedente')],
  },
};

// DAC threshold = límite del tramo intermedio_alto (promedio mensual, 12 meses).
export const UMBRAL_DAC: Record<Exclude<TarifaClave, 'DAC'>, number> = {
  '1A': 450, '1B': 500, '1C': 575, '1D': 625, '1E': 625, '1F': 650,
};

export interface RegionSeed {
  estado: string;
  ciudad: string;
  tarifaClave: TarifaClave;
  hsp: number;
  veranoInicioMes: number;
  veranoFinMes: number;
}

export const REGIONES: RegionSeed[] = [
  { estado: 'Nuevo León', ciudad: 'Monterrey', tarifaClave: '1A', hsp: 5.9, veranoInicioMes: 5, veranoFinMes: 10 },
  { estado: 'Baja California', ciudad: 'Mexicali', tarifaClave: '1E', hsp: 6.2, veranoInicioMes: 5, veranoFinMes: 10 },
  { estado: 'Sonora', ciudad: 'Hermosillo', tarifaClave: '1E', hsp: 6.5, veranoInicioMes: 5, veranoFinMes: 10 },
  { estado: 'Yucatán', ciudad: 'Mérida', tarifaClave: '1F', hsp: 5.8, veranoInicioMes: 4, veranoFinMes: 10 },
  { estado: 'Coahuila', ciudad: 'Torreón', tarifaClave: '1B', hsp: 6.3, veranoInicioMes: 5, veranoFinMes: 10 },
  { estado: 'Chihuahua', ciudad: 'Ciudad Juárez', tarifaClave: '1A', hsp: 6.4, veranoInicioMes: 6, veranoFinMes: 9 },
  { estado: 'Sinaloa', ciudad: 'Culiacán', tarifaClave: '1C', hsp: 6.4, veranoInicioMes: 4, veranoFinMes: 10 },
  { estado: 'Quintana Roo', ciudad: 'Cancún', tarifaClave: '1F', hsp: 5.7, veranoInicioMes: 4, veranoFinMes: 10 },
  { estado: 'Tabasco', ciudad: 'Villahermosa', tarifaClave: '1F', hsp: 5.5, veranoInicioMes: 3, veranoFinMes: 11 },
  { estado: 'Ciudad de México', ciudad: 'Ciudad de México', tarifaClave: '1A', hsp: 5.6, veranoInicioMes: 5, veranoFinMes: 9 },
  { estado: 'Jalisco', ciudad: 'Guadalajara', tarifaClave: '1A', hsp: 5.8, veranoInicioMes: 5, veranoFinMes: 10 },
  { estado: 'Veracruz', ciudad: 'Veracruz', tarifaClave: '1D', hsp: 5.5, veranoInicioMes: 4, veranoFinMes: 10 },
  { estado: 'Tamaulipas', ciudad: 'Tampico', tarifaClave: '1C', hsp: 5.8, veranoInicioMes: 4, veranoFinMes: 10 },
];

export function getTramosSeed(clave: string, temporada: Temporada): TramoDef[] {
  const t = tramos[clave as TarifaClave];
  return t ? t[temporada] : [];
}

export function listTarifasSeed(): TarifaClave[] {
  return Object.keys(tramos) as TarifaClave[];
}

export function getUmbralDac(clave: string): number | null {
  return (UMBRAL_DAC as Record<string, number>)[clave] ?? null;
}

export function findRegion(idOrEstado?: string | number, estado?: string): RegionSeed | null {
  if (typeof idOrEstado === 'number') return REGIONES[idOrEstado] ?? null;
  const q = String(idOrEstado ?? estado ?? '').trim().toLowerCase();
  if (!q) return null;
  return REGIONES.find((r) => r.estado.toLowerCase() === q || r.ciudad.toLowerCase() === q) ?? null;
}

// Season from month (1..12), summer range can wrap the year (e.g. 3..11, 11..3).
export function temporadaDe(region: Pick<RegionSeed, 'veranoInicioMes' | 'veranoFinMes'>, mes = new Date().getMonth() + 1): Temporada {
  const { veranoInicioMes: a, veranoFinMes: b } = region;
  return (a <= b ? mes >= a && mes <= b : mes >= a || mes <= b) ? 'verano' : 'fuera_verano';
}
