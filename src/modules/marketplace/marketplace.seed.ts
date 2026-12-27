// Instaladores verificados (seed espejo del catálogo en MySQL). Misma convención que tariffs.seed.ts.
export interface InstaladorSeed {
  id: number;
  nombre: string;
  ciudad: string;
  estadosServicio: string[];
  panelMarca: string;
  panelPotenciaW: number;
  inversor: string;
  garantiaAnios: number;
  certificaciones: string;
  precioKwpMxn: number;
  rating: number;
}

export const INSTALADORES: InstaladorSeed[] = [
  { id: 1, nombre: 'Sol Norteño', ciudad: 'Hermosillo', estadosServicio: ['Sonora', 'Baja California', 'Sinaloa'], panelMarca: 'Tier 1 monocristalino', panelPotenciaW: 550, inversor: 'String inversor (Growatt)', garantiaAnios: 25, certificaciones: 'FIDE, ANCE', precioKwpMxn: 24500, rating: 4.8 },
  { id: 2, nombre: 'Solar Bajío', ciudad: 'León', estadosServicio: ['Jalisco', 'Guanajuato', 'Ciudad de México'], panelMarca: 'Tier 1 monocristalino', panelPotenciaW: 550, inversor: 'Microinversor (Enphase)', garantiaAnios: 25, certificaciones: 'FIDE, ANCE', precioKwpMxn: 29800, rating: 4.6 },
  { id: 3, nombre: 'Energía Península', ciudad: 'Mérida', estadosServicio: ['Yucatán', 'Quintana Roo', 'Campeche'], panelMarca: 'Tier 1 policristalino', panelPotenciaW: 450, inversor: 'String inversor (Growatt)', garantiaAnios: 20, certificaciones: 'FIDE', precioKwpMxn: 23800, rating: 4.3 },
  { id: 4, nombre: 'MTY Solar Pro', ciudad: 'Monterrey', estadosServicio: ['Nuevo León', 'Coahuila', 'Tamaulipas'], panelMarca: 'Tier 1 monocristalino', panelPotenciaW: 550, inversor: 'Híbrido (con respaldo)', garantiaAnios: 25, certificaciones: 'FIDE, ANCE', precioKwpMxn: 31500, rating: 4.9 },
];
