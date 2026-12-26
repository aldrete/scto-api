// Seed consistency + semaforo math on the user's engine (imported via Node type-stripping).
import test from 'node:test';
import assert from 'node:assert/strict';
import { getTramosSeed, getUmbralDac, listTarifasSeed, temporadaDe } from '../../src/modules/tariffs/tariffs.seed.ts';
import { calcularRecibo, promedioMensualDac } from '../../src/engine/tarifas.ts';

test('seed mirrors sql/init/002_seed.sql: 1F verano blocks', () => {
  const t = getTramosSeed('1F', 'verano');
  assert.deepEqual(
    t.map((x) => [x.tramo, x.limiteKwh, x.precioMxn]),
    [['basico', 400, 0.987], ['intermedio_bajo', 500, 1.245], ['intermedio_alto', 650, 3.296], ['excedente', 999999, 4.4]],
  );
});

test('DAC price is unique and constant across seasons', () => {
  for (const s of ['verano', 'fuera_verano']) {
    const t = getTramosSeed('DAC', s);
    assert.equal(t.length, 1);
    assert.equal(t[0].precioMxn, 6.625);
  }
});

test('all seeded tarifas have umbral DAC except DAC itself', () => {
  for (const clave of listTarifasSeed()) {
    if (clave === 'DAC') assert.equal(getUmbralDac(clave), null);
    else assert.ok(getUmbralDac(clave) > 0, `${clave} missing umbral`);
  }
});

test('temporadaDe handles wrap-around summer (Tabasco 3..11)', () => {
  const region = { veranoInicioMes: 3, veranoFinMes: 11 };
  assert.equal(temporadaDe(region, 4), 'verano');
  assert.equal(temporadaDe(region, 1), 'fuera_verano');
  const coast = { veranoInicioMes: 11, veranoFinMes: 3 };
  assert.equal(temporadaDe(coast, 1), 'verano');
  assert.equal(temporadaDe(coast, 7), 'fuera_verano');
});

test('recibo cross-check with the engine: 620 kWh on 1F verano', () => {
  const r = calcularRecibo(620, getTramosSeed('1F', 'verano'));
  const esperado = 400 * 0.987 + 100 * 1.245 + 120 * 3.296;
  assert.ok(Math.abs(r.totalMxn - esperado) < 0.01);
});

test('DAC promedio: 4 bimestral cycles = 12 months', () => {
  const ciclos = Array.from({ length: 4 }, () => ({ consumoKwh: 700, esBimestral: true }));
  assert.equal(promedioMensualDac(ciclos), 350); // 2800/8
  // 350 < 650 (umbral 1F) → not DAC, but 4 x 1300 = 650 exactly at limit boundary
  const ciclos2 = Array.from({ length: 4 }, () => ({ consumoKwh: 1400, esBimestral: true }));
  assert.equal(promedioMensualDac(ciclos2), 700);
});
