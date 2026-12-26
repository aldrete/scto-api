// Tests del motor (node --test con type-stripping; cero dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularRecibo, esVerano, estimarConsumo, promedioMensualDac, calcularSemaforo,
  dimensionarSistema, simularSolar, consumoConAire, type TramoDef,
} from './tarifas.ts';

// Tarifa 1F verano (seed): básico 400 @0.987, IB 500 @1.245, IA 650 @3.296, exc @4.400
const T1F_VERANO: TramoDef[] = [
  { tramo: 'basico', limiteKwh: 400, precioMxn: 0.987 },
  { tramo: 'intermedio_bajo', limiteKwh: 500, precioMxn: 1.245 },
  { tramo: 'intermedio_alto', limiteKwh: 650, precioMxn: 3.296 },
  { tramo: 'excedente', limiteKwh: Infinity, precioMxn: 4.4 },
];

test('recibo dentro del básico: todo sale barato', () => {
  const r = calcularRecibo(200, T1F_VERANO);
  assert.equal(r.porTramo.length, 1);
  assert.equal(r.porTramo[0].tramo, 'basico');
  assert.ok(Math.abs(r.totalMxn - 200 * 0.987) < 0.01);
});

test('recibo que cruza varios tramos: se reparte acumulado', () => {
  const r = calcularRecibo(620, T1F_VERANO); // 400 + 100 + 120
  assert.equal(r.porTramo.length, 3);
  assert.equal(r.porTramo[0].kwh, 400);
  assert.equal(r.porTramo[1].kwh, 100);
  assert.equal(r.porTramo[2].kwh, 120);
  const esperado = 400 * 0.987 + 100 * 1.245 + 120 * 3.296;
  assert.ok(Math.abs(r.totalMxn - esperado) < 0.01);
});

test('excedente se cobra más caro que el intermedio alto', () => {
  const dentro = calcularRecibo(650, T1F_VERANO).totalMxn;
  const conExc = calcularRecibo(660, T1F_VERANO).totalMxn;
  assert.ok(conExc - dentro > 4); // un kWh extra de excedente cuesta ~4.4
});

test('temporada de verano con meses que cruzan el año', () => {
  assert.equal(esVerano(10, 5, 10), true);
  assert.equal(esVerano(12, 5, 10), false);
  assert.equal(esVerano(1, 11, 3), true);   // enero dentro de verano 11..3
  assert.equal(esVerano(6, 11, 3), false);
});

test('estimarConsumo es el inverso de calcularRecibo', () => {
  const total = calcularRecibo(620, T1F_VERANO).totalMxn;
  const consumo = estimarConsumo(total, T1F_VERANO);
  assert.ok(Math.abs(consumo - 620) < 1, `esperaba ~620, obtuve ${consumo}`);
});

test('promedio móvil DAC: 4 ciclos bimestrales = 12 meses', () => {
  const p = promedioMensualDac([{ consumoKwh: 600 }, { consumoKwh: 640 }, { consumoKwh: 700 }, { consumoKwh: 660 }]);
  assert.ok(Math.abs(p - 325) < 0.01); // (600+640+700+660)/8
});

test('DAC se dispara solo cuando el promedio rebasa el umbral', () => {
  const ok = promedioMensualDac([{ consumoKwh: 600 }, { consumoKwh: 640 }, { consumoKwh: 700 }, { consumoKwh: 660 }]); // 325 < 650
  const mal = promedioMensualDac([{ consumoKwh: 1200 }, { consumoKwh: 1250 }, { consumoKwh: 1300 }, { consumoKwh: 1280 }]); // 628.75 < 650 aún
  const peor = promedioMensualDac([{ consumoKwh: 1300 }, { consumoKwh: 1350 }, { consumoKwh: 1400 }, { consumoKwh: 1380 }]); // 678.75 > 650
  assert.equal(ok < 650, true);
  assert.equal(mal < 650, true);
  assert.equal(peor > 650, true);
});

test('semáforo: verde con margen, amarillo cerca del límite, rojo en DAC', () => {
  const verde = calcularSemaforo({ estaEnDac: false, promedioKwh: 300, umbralKwh: 650, consumoActualKwh: 350, tramos: T1F_VERANO });
  assert.equal(verde.color, 'verde');
  const amarillo = calcularSemaforo({ estaEnDac: false, promedioKwh: 600, umbralKwh: 650, consumoActualKwh: 500, tramos: T1F_VERANO });
  assert.equal(amarillo.color, 'amarillo');
  const rojoDac = calcularSemaforo({ estaEnDac: true, promedioKwh: 300, umbralKwh: 650, consumoActualKwh: 350, tramos: T1F_VERANO });
  assert.equal(rojoDac.color, 'rojo');
  const rojoPromedio = calcularSemaforo({ estaEnDac: false, promedioKwh: 700, umbralKwh: 650, consumoActualKwh: 700, tramos: T1F_VERANO });
  assert.equal(rojoPromedio.color, 'rojo');
  const amarilloExcedente = calcularSemaforo({ estaEnDac: false, promedioKwh: 300, umbralKwh: 650, consumoActualKwh: 700, tramos: T1F_VERANO });
  assert.equal(amarilloExcedente.color, 'amarillo');
});

test('dimensionar: 600 kWh/mes con HSP 6 → ~4.3 kWp → 8 paneles de 550W', () => {
  const d = dimensionarSistema({ consumoMensualKwh: 600, hsp: 6 });
  assert.ok(Math.abs(d.kwpNecesario - 4.27) < 0.05, `${d.kwpNecesario}`);
  assert.equal(d.paneles, 8);
  assert.equal(d.kwpInstalado, 4.4);
});

test('ROI solar: la generación no excede el consumo (medición neta, banco vence a 12 meses)', () => {
  const s = simularSolar({ consumoMensualKwh: 600, hsp: 6, precioPromedioKwh: 3.0, paneles: 16 }); // 8.8 kWp genera ~1240
  assert.equal(s.consumoCubiertoKwh, 600); // tope = consumo
  assert.ok(s.ahorroMensualMxn > 0);
  assert.ok(s.retornoAnios > 0 && s.retornoAnios < 25);
  assert.ok(s.ahorro25AniosMxn > s.inversionMxn * 2);
  assert.equal(s.ahorroNeto25Mxn, s.ahorro25AniosMxn - s.inversionMxn);
});

test('ROI solar: sin paneles no hay ahorro ni retorno', () => {
  const s = simularSolar({ consumoMensualKwh: 600, hsp: 6, precioPromedioKwh: 3.0, paneles: 0 });
  assert.equal(s.ahorroMensualMxn, 0);
  assert.equal(s.retornoMeses, Infinity);
  assert.equal(s.ahorro25AniosMxn, 0);
});

test('what-if aire acondicionado suma consumo mensual', () => {
  assert.equal(consumoConAire(500, 4, 1200), 500 + 4 * 1.2 * 30); // 644
});
