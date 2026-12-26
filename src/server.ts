import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import {
  calcularRecibo, estimarConsumo, promedioMensualDac, calcularSemaforo,
  dimensionarSistema, simularSolar, consumoConAire, esVerano,
  type Temporada, type TramoDef,
} from './engine/tarifas.ts';
import { query, queryOne } from './db.ts';

const PORT = Number(process.env.PORT ?? 4000);
const app = express();
app.use(cors());
app.use(express.json({ limit: '30mb' }));

// ---------- helpers ----------

// shortcut: identidad vía path (hogarId), sin login todavía — cuando exista auth
// debe venir de un JWT verificado (ver AGENTS.md).
function resError(res: Response, req: Request, statusCode: number, message: string, errors?: any[]) {
  res.status(statusCode).json({
    statusCode,
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
    message,
    error: statusCode >= 500 ? 'Internal Server Error' : 'Bad Request',
    ...(errors ? { errors } : {}),
  });
}

function wrap(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

type RegionRow = {
  id: number; estado: string; ciudad: string; tarifa_clave: string;
  hsp: number; verano_inicio_mes: number; verano_fin_mes: number;
};

function temporadaDe(region: Pick<RegionRow, 'verano_inicio_mes' | 'verano_fin_mes'>, fecha = new Date()): Temporada {
  const mes = fecha.getMonth() + 1; // 1..12
  return esVerano(mes, region.verano_inicio_mes, region.verano_fin_mes) ? 'verano' : 'fuera_verano';
}

async function getTramos(tarifaClave: string, temporada: Temporada): Promise<TramoDef[]> {
  const rows = await query<{ tramo: string; limite_kwh: number; precio_mxn: number }>(
    `SELECT tramo, limite_kwh, precio_mxn FROM tramos
     WHERE tarifa_clave = ? AND temporada = ? AND validez_desde = (
       SELECT MAX(validez_desde) FROM tramos WHERE tarifa_clave = ? AND temporada = ?)
     ORDER BY FIELD(tramo,'basico','intermedio_bajo','intermedio_alto','excedente')`,
    [tarifaClave, temporada, tarifaClave, temporada],
  );
  return rows.map((r) => ({
    tramo: r.tramo as TramoDef['tramo'],
    limiteKwh: Number(r.limite_kwh),
    precioMxn: Number(r.precio_mxn),
  }));
}

async function getRegion(regionId: number): Promise<RegionRow | undefined> {
  return queryOne<RegionRow>('SELECT * FROM regiones WHERE id = ?', [regionId]);
}

const MONTO = (n: unknown) => Number(n) || 0;

// ---------- health ----------

app.get('/health', (_req, res) => res.json({ status: 'ok', servicio: 'scto-api' }));

// ---------- catálogos ----------

app.get('/api/v1/estados', wrap(async (_req, res) => {
  const rows = await query(
    'SELECT id, estado, ciudad, tarifa_clave, hsp FROM regiones ORDER BY estado, ciudad',
  );
  res.json(rows.map((r) => ({
    id: r.id, estado: r.estado, ciudad: r.ciudad,
    tarifaClave: r.tarifa_clave, hsp: Number(r.hsp),
  })));
}));

app.get('/api/v1/tarifas/:clave/tramos', wrap(async (req, res) => {
  const temporada = (req.query.temporada as Temporada) ?? 'verano';
  if (!['verano', 'fuera_verano'].includes(temporada)) {
    return resError(res, req, 400, 'La temporada debe ser "verano" o "fuera_verano".');
  }
  const tramos = await getTramos(String(req.params.clave), temporada);
  if (tramos.length === 0) return resError(res, req, 404, 'No encontramos esa tarifa.');
  res.json({ tarifaClave: req.params.clave, temporada, tramos });
}));

// ---------- hogares (tenant) ----------

app.post('/api/v1/hogares', wrap(async (req, res) => {
  const { nombre, regionId, tarifaClave, consumoKwh, montoUltimoRecibo } = req.body ?? {};
  const region = typeof regionId === 'number' ? await getRegion(regionId) : undefined;
  if (!region) {
    return resError(res, req, 400, 'Necesitamos saber tu ciudad para continuar.', [
      { field: 'regionId', message: 'regionId es obligatorio y debe existir en el catálogo' },
    ]);
  }
  const tarifa = (typeof tarifaClave === 'string' && tarifaClave) || region.tarifa_clave;
  const temporada = temporadaDe(region);
  const tramos = await getTramos(tarifa, temporada);
  if (tramos.length === 0) return resError(res, req, 400, 'No encontramos los precios de esa tarifa.');

  let consumo = MONTO(consumoKwh);
  const monto = MONTO(montoUltimoRecibo);
  if (!consumo && monto > 0) consumo = estimarConsumo(monto, tramos);
  if (consumo <= 0) {
    return resError(res, req, 400, 'Dinos cuánto pagaste en tu último recibo (o cuántos kWh usaste).', [
      { field: 'montoUltimoRecibo', message: 'montoUltimoRecibo o consumoKwh son obligatorios' },
    ]);
  }

  const enDac = tarifa === 'DAC';
  const r = await query<any>(
    'INSERT INTO hogares (tenant_id, nombre, region_id, tarifa_clave, en_dac) VALUES (0, ?, ?, ?, ?)',
    [String(nombre ?? 'Mi hogar'), region.id, tarifa, enDac ? 1 : 0],
  );
  const hogarId = Number(r.insertId);
  await query('UPDATE hogares SET tenant_id = id WHERE id = ?', [hogarId]);

  const hoy = new Date();
  const fin = new Date(hoy); fin.setDate(fin.getDate() - 1);
  const inicio = new Date(fin); inicio.setMonth(inicio.getMonth() - 2);
  const total = calcularRecibo(consumo, tramos).totalMxn;
  await query(
    `INSERT INTO recibos (tenant_id, transaction_no, periodo_inicio, periodo_fin, consumo_kwh, monto_mxn)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [hogarId, `R-${hogarId}-${Date.now()}`, inicio.toISOString().slice(0, 10), fin.toISOString().slice(0, 10),
      consumo, Number(monto > 0 ? monto : total.toFixed(2))],
  );

  res.status(201).json({
    id: hogarId,
    mensajeEs: '¡Listo! Ya tenemos tu recibo calculado.',
  });
}));

async function cargarHogar(hogarId: number) {
  return queryOne<any>(
    `SELECT h.*, r.estado, r.ciudad, r.hsp, r.verano_inicio_mes, r.verano_fin_mes
     FROM hogares h JOIN regiones r ON r.id = h.region_id
     WHERE h.id = ? AND h.deleted_at IS NULL`,
    [hogarId],
  );
}

async function recibosDe(hogarId: number) {
  return query<any>(
    `SELECT id, periodo_inicio, periodo_fin, consumo_kwh, monto_mxn, es_bimestral
     FROM recibos WHERE tenant_id = ? AND deleted_at IS NULL AND status = 'activo'
     ORDER BY periodo_fin DESC LIMIT 4`,
    [hogarId],
  );
}

app.get('/api/v1/hogares/:id(\\d+)', wrap(async (req, res) => {
  const hogar = await cargarHogar(Number(req.params.id));
  if (!hogar) return resError(res, req, 404, 'No encontramos ese hogar.');
  res.json({
    id: hogar.id, nombre: hogar.nombre, estado: hogar.estado, ciudad: hogar.ciudad,
    tarifaClave: hogar.tarifa_clave, enDac: !!hogar.en_dac, hsp: Number(hogar.hsp),
  });
}));

app.post('/api/v1/hogares/:id(\\d+)/recibos', wrap(async (req, res) => {
  const hogarId = Number(req.params.id);
  const hogar = await cargarHogar(hogarId);
  if (!hogar) return resError(res, req, 404, 'No encontramos ese hogar.');
  const { consumoKwh, montoMxn, periodoInicio, periodoFin, esBimestral = true } = req.body ?? {};
  const consumo = MONTO(consumoKwh);
  if (consumo <= 0) {
    return resError(res, req, 400, 'Necesitamos cuántos kWh dice tu recibo.', [
      { field: 'consumoKwh', message: 'consumoKwh debe ser mayor a 0' },
    ]);
  }
  const temporada = temporadaDe(hogar);
  const tramos = await getTramos(hogar.tarifa_clave, temporada);
  const monto = MONTO(montoMxn) > 0 ? MONTO(montoMxn) : calcularRecibo(consumo, tramos).totalMxn;
  const hoy = new Date().toISOString().slice(0, 10);
  await query(
    `INSERT INTO recibos (tenant_id, transaction_no, periodo_inicio, periodo_fin, consumo_kwh, monto_mxn, es_bimestral)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [hogarId, `R-${hogarId}-${Date.now()}`, String(periodoInicio ?? hoy), String(periodoFin ?? hoy), consumo, Number(monto.toFixed(2)), esBimestral ? 1 : 0],
  );
  res.status(201).json({ mensajeEs: 'Recibo guardado. Con cada recibo tu semáforo se vuelve más preciso.' });
}));

/** GET semáforo: el corazón del dashboard. */
app.get('/api/v1/hogares/:id(\\d+)/semaforo', wrap(async (req, res) => {
  const hogar = await cargarHogar(Number(req.params.id));
  if (!hogar) return resError(res, req, 404, 'No encontramos ese hogar.');

  const temporada = temporadaDe(hogar);
  const tramos = await getTramos(hogar.tarifa_clave, temporada);
  const recibos = await recibosDe(hogar.id);
  if (recibos.length === 0) {
    return resError(res, req, 422, 'Aún no hay recibos registrados para calcular tu semáforo.');
  }

  const ultimo = recibos[0];
  const consumoActual = Number(ultimo.consumo_kwh);
  const ordenados = recibos.slice().reverse();
  const promedio = promedioMensualDac(ordenados.map((r) => ({
    consumoKwh: Number(r.consumo_kwh), esBimestral: !!r.es_bimestral,
  })));

  const umbralRow = await queryOne<{ promedio_kwh_mensual: number }>(
    'SELECT promedio_kwh_mensual FROM umbral_dac WHERE tarifa_clave = ?',
    [hogar.tarifa_clave],
  );
  const umbral = umbralRow ? Number(umbralRow.promedio_kwh_mensual) : 0;

  const semaforo = calcularSemaforo({
    estaEnDac: !!hogar.en_dac,
    promedioKwh: promedio,
    umbralKwh: umbral,
    consumoActualKwh: consumoActual,
    tramos,
  });

  const desglose = calcularRecibo(consumoActual, tramos);
  const nombresEs: Record<string, string> = {
    basico: 'Básico (el más barato)',
    intermedio_bajo: 'Intermedio bajo',
    intermedio_alto: 'Intermedio alto',
    excedente: 'Excedente (el más caro)',
  };

  res.json({
    hogar: { id: hogar.id, nombre: hogar.nombre, estado: hogar.estado, ciudad: hogar.ciudad, tarifaClave: hogar.tarifa_clave },
    semaforo,
    reciboActual: {
      periodoInicio: ultimo.periodo_inicio, periodoFin: ultimo.periodo_fin,
      consumoKwh: consumoActual, montoMxn: Number(ultimo.monto_mxn),
      temporada,
      desglose: desglose.porTramo.map((t) => ({
        tramo: nombresEs[t.tramo], kwh: Math.round(t.kwh * 10) / 10, mxn: Math.round(t.mxn * 100) / 100,
      })),
      totalCalculadoMxn: Math.round(desglose.totalMxn * 100) / 100,
    },
    limiteDacKwh: umbral,
    recibos: recibos.map((r) => ({
      periodoFin: r.periodo_fin, consumoKwh: Number(r.consumo_kwh), montoMxn: Number(r.monto_mxn),
    })),
  });
}));

/** POST simulaciones: sliders "what-if" (horas de aire / paneles). */
app.post('/api/v1/hogares/:id(\\d+)/simulaciones', wrap(async (req, res) => {
  const hogar = await cargarHogar(Number(req.params.id));
  if (!hogar) return resError(res, req, 404, 'No encontramos ese hogar.');

  const { horasAireDiarias = 0, paneles } = req.body ?? {};
  const horas = Math.max(0, Math.min(24, MONTO(horasAireDiarias)));
  const temporada = temporadaDe(hogar);
  const tramos = await getTramos(hogar.tarifa_clave, temporada);
  const recibos = await recibosDe(hogar.id);
  if (recibos.length === 0) {
    return resError(res, req, 422, 'Aún no hay recibos registrados para simular.');
  }

  const consumoBase = Number(recibos[0].consumo_kwh);
  const consumoSim = consumoConAire(consumoBase, horas);
  const reciboSim = calcularRecibo(consumoSim, tramos);

  // Proyección del promedio móvil con el ciclo simulado (últimos 3 recibos + este).
  const previos = recibos.slice(1, 4).map((r) => ({ consumoKwh: Number(r.consumo_kwh), esBimestral: !!r.es_bimestral }));
  const promedioSim = promedioMensualDac([...previos, { consumoKwh: consumoSim, esBimestral: true }]);
  const umbralRow = await queryOne<{ promedio_kwh_mensual: number }>(
    'SELECT promedio_kwh_mensual FROM umbral_dac WHERE tarifa_clave = ?', [hogar.tarifa_clave],
  );
  const umbral = umbralRow ? Number(umbralRow.promedio_kwh_mensual) : 0;
  const semaforoSim = calcularSemaforo({
    estaEnDac: !!hogar.en_dac, promedioKwh: promedioSim, umbralKwh: umbral,
    consumoActualKwh: consumoSim, tramos,
  });

  const respuesta: any = {
    consumoSimuladoKwh: Math.round(consumoSim * 10) / 10,
    reciboSimuladoMxn: Math.round(reciboSim.totalMxn * 100) / 100,
    desgloseSimulado: reciboSim.porTramo.map((t) => ({ tramo: t.tramo, kwh: Math.round(t.kwh * 10) / 10, mxn: Math.round(t.mxn * 100) / 100 })),
    semaforoSimulado: semaforoSim,
  };

  const nPaneles = Number(paneles);
  if (Number.isFinite(nPaneles) && nPaneles > 0) {
    const precioPromedio = reciboSim.totalMxn / consumoSim;
    const solar = simularSolar({
      consumoMensualKwh: consumoSim, hsp: Number(hogar.hsp),
      precioPromedioKwh: precioPromedio, paneles: nPaneles,
    });
    const gen = solar.generacionMensualKwh;
    const reciboConSolar = calcularRecibo(Math.max(0, consumoSim - gen), tramos);
    respuesta.solar = {
      paneles: solar.paneles,
      kwpInstalado: solar.kwpInstalado,
      generacionMensualKwh: solar.generacionMensualKwh,
      reciboConSolarMxn: Math.round(reciboConSolar.totalMxn * 100) / 100,
      ahorroMensualMxn: Math.round((reciboSim.totalMxn - reciboConSolar.totalMxn) * 100) / 100,
      inversionMxn: solar.inversionMxn,
      retornoAnios: solar.retornoAnios,
      ahorro25AniosMxn: solar.ahorro25AniosMxn,
      ahorroNeto25Mxn: solar.ahorroNeto25Mxn,
    };
  }

  res.json(respuesta);
}));

/** POST simulación solar pública (la usa el MCP y el widget). */
app.post('/api/v1/simulaciones/solar', wrap(async (req, res) => {
  const { regionId, hsp, consumoMensualKwh, paneles, montoMxn } = req.body ?? {};
  const consumo = MONTO(consumoMensualKwh);
  if (consumo <= 0) {
    return resError(res, req, 400, 'Necesitamos tu consumo mensual en kWh.', [
      { field: 'consumoMensualKwh', message: 'consumoMensualKwh debe ser mayor a 0' },
    ]);
  }
  let hspNum = MONTO(hsp);
  let precioPromedio = 3.0;
  let estadoCiudad = '';
  if (regionId) {
    const region = await getRegion(Number(regionId));
    if (region) {
      hspNum = hspNum || Number(region.hsp);
      estadoCiudad = `${region.ciudad}, ${region.estado}`;
      const tramos = await getTramos(region.tarifa_clave, temporadaDe(region));
      precioPromedio = calcularRecibo(consumo, tramos).totalMxn / consumo;
    }
  }
  if (hspNum <= 0) {
    return resError(res, req, 400, 'Necesitamos las Horas Solar Pico (hsp) o un regionId válido.', [
      { field: 'hsp', message: 'hsp o regionId son obligatorios' },
    ]);
  }
  if (MONTO(montoMxn) > 0 && !paneles) {
    // sin monto, la simulación usa el consumo directo
  }
  const dim = dimensionarSistema({ consumoMensualKwh: consumo, hsp: hspNum });
  const solar = simularSolar({
    consumoMensualKwh: consumo, hsp: hspNum, precioPromedioKwh: precioPromedio,
    paneles: paneles != null ? Number(paneles) : dim.paneles,
  });
  res.json({ estadoCiudad, hsp: hspNum, precioPromedioKwh: Math.round(precioPromedio * 100) / 100, sugerido: dim, ...solar });
}));

// ---------- instaladores ----------

app.get('/api/v1/instaladores', wrap(async (req, res) => {
  const estado = req.query.estado as string | undefined;
  const rows = estado
    ? await query(
      `SELECT * FROM instaladores WHERE deleted_at IS NULL AND status = 'activo'
       AND JSON_CONTAINS(estados_servicio, JSON_QUOTE(?)) ORDER BY rating DESC`,
      [estado],
    )
    : await query('SELECT * FROM instaladores WHERE deleted_at IS NULL AND status = \'activo\' ORDER BY rating DESC');
  res.json(rows.map((r) => ({
    id: r.id, nombre: r.nombre, ciudad: r.ciudad,
    estadosServicio: typeof r.estados_servicio === 'string' ? JSON.parse(r.estados_servicio) : r.estados_servicio,
    panelMarca: r.panel_marca, panelPotenciaW: r.panel_potencia_w, inversor: r.inversor,
    garantiaAnios: r.garantia_anios, certificaciones: r.certificaciones,
    precioKwpMxn: r.precio_kwp_mxn, rating: Number(r.rating),
  })));
}));

app.post('/api/v1/instaladores/cotizaciones', wrap(async (req, res) => {
  const { hogarId, instaladorId } = req.body ?? {};
  const hogar = await cargarHogar(Number(hogarId));
  if (!hogar) return resError(res, req, 404, 'No encontramos ese hogar.');
  const inst = await queryOne<any>(
    'SELECT * FROM instaladores WHERE id = ? AND deleted_at IS NULL', [Number(instaladorId)],
  );
  if (!inst) return resError(res, req, 404, 'No encontramos ese instalador.');

  const recibos = await recibosDe(hogar.id);
  const consumoUltimo = recibos[0] ? Number(recibos[0].consumo_kwh) : null;
  const contexto = {
    estado: hogar.estado, ciudad: hogar.ciudad, tarifaClave: hogar.tarifa_clave,
    consumoKwhUltimo: consumoUltimo, hsp: Number(hogar.hsp),
  };
  const r = await query<any>(
    `INSERT INTO cotizaciones (tenant_id, transaction_no, instalador_id, contexto_json, processed_at)
     VALUES (?, ?, ?, ?, NULL)`,
    [hogar.id, `C-${hogar.id}-${Date.now()}`, inst.id, JSON.stringify(contexto)],
  );
  res.status(201).json({
    id: Number(r.insertId),
    mensajeEs: `¡Listo! Enviamos tu información a ${inst.nombre}. Te contactarán con tu cotización en menos de 48 horas.`,
  });
}));

// ---------- parseo de recibos (OCR / sandbox) ----------

function parseTextoRecibo(texto: string) {
  const tarifaMatch = texto.match(/tarifa\s+(?:dom[eé]stica\s+)?(?:de\s+alto\s+consumo\s+)?(\d{1,2}[A-F]|DAC|PDBT)/i);
  const consumoMatch = texto.match(/([\d.,]+)\s*k?wh/i);
  const montoMatch = texto.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  const periodoMatch = texto.match(/(\d{1,2}[\/-][A-ZÁÉÍÓÚÜÑa-z]{3}[\/-]\d{2,4})\s*(?:al|a|-|AL)\s*(\d{1,2}[\/-][A-ZÁÉÍÓÚÜÑa-z]{3}[\/-]\d{2,4})/);
  const limpiar = (s: string) => Number(s.replace(/,/g, ''));
  return {
    tarifaClave: tarifaMatch ? tarifaMatch[1].toUpperCase().replace(/^0/, '') : null,
    consumoKwh: consumoMatch ? limpiar(consumoMatch[1]) : null,
    montoMxn: montoMatch ? limpiar(montoMatch[1]) : null,
    periodo: periodoMatch ? { inicio: periodoMatch[1], fin: periodoMatch[2] } : null,
  };
}

app.post('/api/v1/recibos/parse', wrap(async (req, res) => {
  const { datosJson, archivoBase64, nombre } = req.body ?? {};

  // Modo sandbox: el cliente ya extrajo los datos (fixture / flujo manual).
  if (datosJson && typeof datosJson === 'object') {
    const d = datosJson as any;
    if (!d.consumoKwh || !d.tarifaClave) {
      return resError(res, req, 422, 'Al recibo le faltan datos clave (tarifa o consumo).', [
        { field: 'datosJson', message: 'tarifaClave y consumoKwh son obligatorios' },
      ]);
    }
    return res.json({
      fuente: 'json',
      tarifaClave: String(d.tarifaClave).toUpperCase(),
      consumoKwh: Number(d.consumoKwh),
      montoMxn: Number(d.montoMxn ?? 0),
      periodo: d.periodo ?? null,
      mensajeEs: 'Leímos tu recibo sin problema. Solo confirma los datos.',
    });
  }

  if (!archivoBase64) {
    return resError(res, req, 400, 'Sube una foto o el PDF de tu recibo, o entra los 3 datos a mano.', [
      { field: 'archivoBase64', message: 'archivoBase64 o datosJson son obligatorios' },
    ]);
  }

  const buffer = Buffer.from(String(archivoBase64), 'base64');
  const es = String(nombre ?? '').toLowerCase();
  const esPdf = es.endsWith('.pdf') || buffer.subarray(0, 4).toString() === '%PDF';
  const esImagen = /\.(png|jpe?g|webp)$/i.test(es) || buffer.subarray(0, 3).toString('hex').startsWith('ffd8ff') || buffer.subarray(0, 8).toString('hex').startsWith('89504e47');

  let texto = '';
  if (esPdf) {
    try {
      const pdf = await pdfParse(buffer);
      texto = pdf.text;
    } catch { /* PDF sin capa de texto: cae al OCR si está habilitado */ }
  }

  // OCR opcional (perfil "ocr" + OCR_ENABLED=true)
  if ((!texto || esImagen) && String(process.env.OCR_ENABLED) === 'true') {
    const ocrRes = await fetch(`${process.env.OCR_URL ?? 'http://ocr-worker:8080/parse'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archivoBase64: String(archivoBase64), nombre: nombre ?? 'recibo' }),
    });
    if (ocrRes.ok) {
      const j = (await ocrRes.json()) as { texto?: string };
      texto = j.texto ?? '';
    }
  }

  const datos = parseTextoRecibo(texto);
  if (!datos.tarifaClave || !datos.consumoKwh) {
    return resError(res, req, 422,
      'No pudimos leer todos los datos de tu recibo. Inténtalo de nuevo con la foto más clara, o entra los 3 datos a mano: ciudad, tarifa y cuánto pagaste.',
      datos,
    );
  }
  res.json({
    fuente: esImagen ? 'ocr' : 'pdf',
    ...datos,
    mensajeEs: 'Leímos tu recibo. Confirma que los datos estén bien antes de continuar.',
  });
}));

// ---------- error handler ----------

app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error('[api] error:', err.message);
  resError(res, req, 500, 'Algo falló de nuestro lado. Inténtalo de nuevo en unos segundos.');
});

app.listen(PORT, () => console.log(`[scto-api] escuchando en :${PORT}`));
