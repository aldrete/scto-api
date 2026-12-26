// Motor de cálculo CFE / solar. Funciones puras, sin I/O — todo testable.
// Reglas modeladas:
//  - Recibo por tramos acumulados (básico, intermedio bajo/alto, excedente) según tarifa/temporada.
//  - DAC: promedio móvil de 12 meses sobre ciclos bimestrales (suma de últimos 4 ciclos / 8 meses).
//  - Medición neta: generación solar descuenta consumo 1:1 por ciclo.
//  - ROI solar: dimensionamiento por Horas Solar Pico, retorno y ahorro a 25 años.

export type Temporada = 'verano' | 'fuera_verano';
export type Tramo = 'basico' | 'intermedio_bajo' | 'intermedio_alto' | 'excedente';
export type ColorSemaforo = 'verde' | 'amarillo' | 'rojo';

export interface TramoDef {
  tramo: Tramo;
  limiteKwh: number;   // límite acumulado del tramo
  precioMxn: number;   // $/kWh
}

export interface DetalleTramo { tramo: Tramo; kwh: number; mxn: number; }

export interface ResultadoRecibo {
  consumoKwh: number;
  porTramo: DetalleTramo[];
  totalMxn: number;
}

export function esVerano(mes: number, veranoInicioMes: number, veranoFinMes: number): boolean {
  // El verano puede cruzar el año (ej. Tabasco 3..11, o costas 11..3).
  return veranoInicioMes <= veranoFinMes
    ? mes >= veranoInicioMes && mes <= veranoFinMes
    : mes >= veranoInicioMes || mes <= veranoFinMes;
}

export function calcularRecibo(consumoKwh: number, tramos: TramoDef[]): ResultadoRecibo {
  const orden: Tramo[] = ['basico', 'intermedio_bajo', 'intermedio_alto', 'excedente'];
  let restante = Math.max(0, consumoKwh);
  let limitePrevio = 0;
  const porTramo: DetalleTramo[] = [];
  for (const nombre of orden) {
    const def = tramos.find((t) => t.tramo === nombre);
    if (!def || restante <= 0) break;
    const limite = nombre === 'excedente' ? Infinity : def.limiteKwh;
    const kwh = Math.min(restante, limite - limitePrevio);
    porTramo.push({ tramo: nombre, kwh, mxn: kwh * def.precioMxn });
    restante -= kwh;
    limitePrevio = limite;
  }
  const totalMxn = porTramo.reduce((s, t) => s + t.mxn, 0);
  return { consumoKwh, porTramo, totalMxn };
}

/** Inverso: dado un monto de recibo, estima el consumo kWh (búsqueda binaria). */
export function estimarConsumo(montoMxn: number, tramos: TramoDef[]): number {
  if (montoMxn <= 0) return 0;
  let bajo = 0;
  let alto = 60000;
  for (let i = 0; i < 40; i++) {
    const medio = (bajo + alto) / 2;
    if (calcularRecibo(medio, tramos).totalMxn < montoMxn) bajo = medio;
    else alto = medio;
  }
  return Math.round(((bajo + alto) / 2) * 10) / 10;
}

export interface Ciclo { consumoKwh: number; esBimestral?: boolean; }

/** Promedio mensual para DAC: últimos 4 ciclos bimestrales = 12 meses. */
export function promedioMensualDac(recibos: Ciclo[]): number {
  const ultimos = recibos.slice(-4);
  if (ultimos.length === 0) return 0;
  const meses = ultimos.reduce((s, r) => s + (r.esBimestral === false ? 1 : 2), 0);
  const kwh = ultimos.reduce((s, r) => s + r.consumoKwh, 0);
  return kwh / Math.max(1, meses);
}

export interface EstadoSemaforo {
  color: ColorSemaforo;
  tituloEs: string;
  explicacionEs: string;
  promedioKwh: number;
  umbralKwh: number;
  porcentajeUmbral: number; // 0..1+
}

/**
 * Semáforo de consumo:
 *  Rojo   — en DAC, o el promedio ya rebasa el límite de DAC.
 *  Amarillo — en excedente ahora, o el promedio está a 15% o menos del límite DAC.
 *  Verde  — dentro de los tramos subsidiados con margen.
 */
export function calcularSemaforo(opts: {
  estaEnDac: boolean;
  promedioKwh: number;
  umbralKwh: number;
  consumoActualKwh: number;
  tramos: TramoDef[];
  margenAmarillo?: number;
}): EstadoSemaforo {
  const { estaEnDac, promedioKwh, umbralKwh, consumoActualKwh, tramos, margenAmarillo = 0.85 } = opts;
  const pct = umbralKwh > 0 ? promedioKwh / umbralKwh : 0;
  const limiteIA = tramos.find((t) => t.tramo === 'intermedio_alto')?.limiteKwh ?? 0;
  const enExcedente = consumoActualKwh > limiteIA;

  if (estaEnDac || pct > 1) {
    return {
      color: 'rojo',
      tituloEs: estaEnDac ? 'Estás en la tarifa DAC (pagas caro)' : 'Vas camino a la tarifa DAC',
      explicacionEs: estaEnDac
        ? 'CFE te clasificó como "Doméstica de Alto Consumo": pierdes el subsidio y cada kWh cuesta más del doble. Para salir necesitas bajar tu promedio de 12 meses por debajo del límite durante 4 recibos seguidos.'
        : `Tu promedio de 12 meses supera el límite de tu tarifa. Si sigues así, en el próximo recibo podrías pasar a la tarifa DAC y pagar mucho más. Reduce tu consumo lo antes posible.`,
      promedioKwh, umbralKwh, porcentajeUmbral: pct,
    };
  }
  if (pct >= margenAmarillo || enExcedente) {
    return {
      color: 'amarillo',
      tituloEs: enExcedente ? 'Ya pagas "excedente" en este recibo' : 'Te estás acercando al límite',
      explicacionEs: enExcedente
        ? 'Parte de tu consumo ya sale del rango con subsidio y se cobra a precio caro. Bajar un poco de consumo te ahorra dinero de inmediato.'
        : `Tu promedio de 12 meses va en ${Math.round(pct * 100)}% del límite. Un aire acondicionado un par de horas extra al día puede empujarte a la tarifa DAC.`,
      promedioKwh, umbralKwh, porcentajeUmbral: pct,
    };
  }
  return {
    color: 'verde',
    tituloEs: 'Vas bien: mantente así',
    explicacionEs: `Tu promedio de 12 meses va en ${Math.round(pct * 100)}% del límite de tu tarifa. Estás aprovechando el subsidio de CFE al máximo.`,
    promedioKwh, umbralKwh, porcentajeUmbral: pct,
  };
}

export interface Dimensionamiento {
  kwpNecesario: number;
  paneles: number;
  kwpInstalado: number;
  potenciaPanelW: number;
}

/** Dimensiona el sistema para cubrir el consumo mensual con Horas Solar Pico. */
export function dimensionarSistema(opts: {
  consumoMensualKwh: number;
  hsp: number;
  potenciaPanelW?: number;
  derate?: number; // pérdidas típicas del sistema (0.78 = 22%)
}): Dimensionamiento {
  const { consumoMensualKwh, hsp, potenciaPanelW = 550, derate = 0.78 } = opts;
  const kwpNecesario = hsp > 0 ? consumoMensualKwh / (hsp * 30 * derate) : 0;
  const paneles = Math.ceil((kwpNecesario * 1000) / potenciaPanelW);
  const kwpInstalado = (paneles * potenciaPanelW) / 1000;
  return { kwpNecesario: round2(kwpNecesario), paneles, kwpInstalado, potenciaPanelW };
}

export interface ResultadoSolar {
  kwpInstalado: number;
  paneles: number;
  generacionMensualKwh: number;
  consumoCubiertoKwh: number;
  coberturaPct: number;
  ahorroMensualMxn: number;
  inversionMxn: number;
  retornoMeses: number;   // Infinity si no hay ahorro
  retornoAnios: number;
  ahorro25AniosMxn: number;
  ahorroNeto25Mxn: number;
}

/**
 * ROI solar con medición neta: la generación no excede el consumo (el banco vence
 * a 12 meses), escalamiento de tarifa 5%/año y degradación de paneles 0.5%/año.
 */
export function simularSolar(opts: {
  consumoMensualKwh: number;
  hsp: number;
  precioPromedioKwh: number;
  paneles?: number;
  potenciaPanelW?: number;
  costoKwpMxn?: number;
  derate?: number;
  escaladoTarifaAnual?: number;
  degradacionAnual?: number;
}): ResultadoSolar {
  const {
    consumoMensualKwh, hsp, precioPromedioKwh, paneles, potenciaPanelW = 550,
    costoKwpMxn = 25000, derate = 0.78, escaladoTarifaAnual = 0.05, degradacionAnual = 0.005,
  } = opts;
  const nPaneles = paneles ?? dimensionarSistema({ consumoMensualKwh, hsp, potenciaPanelW, derate }).paneles;
  const kwpInstalado = (nPaneles * potenciaPanelW) / 1000;
  const generacionMensual = kwpInstalado * hsp * 30 * derate;
  const consumoCubierto = Math.min(generacionMensual, consumoMensualKwh);
  const ahorroMensual = consumoCubierto * precioPromedioKwh;
  const inversion = kwpInstalado * costoKwpMxn;
  const retornoMeses = ahorroMensual > 0 ? inversion / ahorroMensual : Infinity;

  let ahorro25 = 0;
  let precio = precioPromedioKwh;
  let gen = generacionMensual;
  for (let anio = 0; anio < 25; anio++) {
    ahorro25 += Math.min(gen, consumoMensualKwh) * precio * 12;
    precio *= 1 + escaladoTarifaAnual;
    gen *= 1 - degradacionAnual;
  }
  return {
    kwpInstalado,
    paneles: nPaneles,
    generacionMensualKwh: round2(generacionMensual),
    consumoCubiertoKwh: round2(consumoCubierto),
    coberturaPct: consumoMensualKwh > 0 ? round2((consumoCubierto / consumoMensualKwh) * 100) : 0,
    ahorroMensualMxn: round2(ahorroMensual),
    inversionMxn: Math.round(inversion),
    retornoMeses: round2(retornoMeses),
    retornoAnios: round2(retornoMeses / 12),
    ahorro25AniosMxn: Math.round(ahorro25),
    ahorroNeto25Mxn: Math.round(ahorro25 - inversion),
  };
}

/** What-if: horas diarias de aire acondicionado → kWh extra al mes. */
export function consumoConAire(consumoBaseKwh: number, horasAireDiarias: number, potenciaAireW = 1200): number {
  return consumoBaseKwh + horasAireDiarias * (potenciaAireW / 1000) * 30;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
