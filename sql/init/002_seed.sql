-- SCTO — datos semilla
-- IMPORTANTE: precios y límites representativos (validez 2026-01-01).
-- Antes de un release real: verificar tarifas y precios vigentes de CFE.
-- Precios MXN/kWh (aprox. vigencia 2024-2026):
--   básico 0.987 | intermedio bajo 1.245 | intermedio alto 3.296 | excedente 4.400 | DAC 6.625

INSERT INTO tarifas (clave, tipo, descripcion_es) VALUES
 ('1A','domestica','Doméstica 1A — clima templado'),
 ('1B','domestica','Doméstica 1B — clima semicaluroso'),
 ('1C','domestica','Doméstica 1C — clima cálido semihúmedo'),
 ('1D','domestica','Doméstica 1D — clima cálido húmedo'),
 ('1E','domestica','Doméstica 1E — clima muy cálido semiseco'),
 ('1F','domestica','Doméstica 1F — clima muy cálido húmedo (mayor subsidio de verano)'),
 ('DAC','domestica','Doméstica de Alto Consumo — sin subsidio, precio castigo'),
 ('PDBT','comercial','Pequeña Demanda en Baja Tensión — PYMEs y comercios');

-- Límites acumulados (kWh/mes) por tarifa/temporada. Verano tiene límites altos.
INSERT INTO tramos (tarifa_clave, temporada, tramo, limite_kwh, precio_mxn, validez_desde) VALUES
 ('1A','verano','basico',250,0.987,'2026-01-01'), ('1A','verano','intermedio_bajo',325,1.245,'2026-01-01'), ('1A','verano','intermedio_alto',450,3.296,'2026-01-01'), ('1A','verano','excedente',999999,4.400,'2026-01-01'),
 ('1A','fuera_verano','basico',75,0.987,'2026-01-01'), ('1A','fuera_verano','intermedio_bajo',175,1.245,'2026-01-01'), ('1A','fuera_verano','intermedio_alto',300,3.296,'2026-01-01'), ('1A','fuera_verano','excedente',999999,4.400,'2026-01-01'),
 ('1B','verano','basico',300,0.987,'2026-01-01'), ('1B','verano','intermedio_bajo',375,1.245,'2026-01-01'), ('1B','verano','intermedio_alto',500,3.296,'2026-01-01'), ('1B','verano','excedente',999999,4.400,'2026-01-01'),
 ('1B','fuera_verano','basico',75,0.987,'2026-01-01'), ('1B','fuera_verano','intermedio_bajo',175,1.245,'2026-01-01'), ('1B','fuera_verano','intermedio_alto',300,3.296,'2026-01-01'), ('1B','fuera_verano','excedente',999999,4.400,'2026-01-01'),
 ('1C','verano','basico',400,0.987,'2026-01-01'), ('1C','verano','intermedio_bajo',450,1.245,'2026-01-01'), ('1C','verano','intermedio_alto',575,3.296,'2026-01-01'), ('1C','verano','excedente',999999,4.400,'2026-01-01'),
 ('1C','fuera_verano','basico',100,0.987,'2026-01-01'), ('1C','fuera_verano','intermedio_bajo',225,1.245,'2026-01-01'), ('1C','fuera_verano','intermedio_alto',450,3.296,'2026-01-01'), ('1C','fuera_verano','excedente',999999,4.400,'2026-01-01'),
 ('1D','verano','basico',400,0.987,'2026-01-01'), ('1D','verano','intermedio_bajo',500,1.245,'2026-01-01'), ('1D','verano','intermedio_alto',625,3.296,'2026-01-01'), ('1D','verano','excedente',999999,4.400,'2026-01-01'),
 ('1D','fuera_verano','basico',100,0.987,'2026-01-01'), ('1D','fuera_verano','intermedio_bajo',225,1.245,'2026-01-01'), ('1D','fuera_verano','intermedio_alto',450,3.296,'2026-01-01'), ('1D','fuera_verano','excedente',999999,4.400,'2026-01-01'),
 ('1E','verano','basico',400,0.987,'2026-01-01'), ('1E','verano','intermedio_bajo',500,1.245,'2026-01-01'), ('1E','verano','intermedio_alto',625,3.296,'2026-01-01'), ('1E','verano','excedente',999999,4.400,'2026-01-01'),
 ('1E','fuera_verano','basico',100,0.987,'2026-01-01'), ('1E','fuera_verano','intermedio_bajo',225,1.245,'2026-01-01'), ('1E','fuera_verano','intermedio_alto',450,3.296,'2026-01-01'), ('1E','fuera_verano','excedente',999999,4.400,'2026-01-01'),
 ('1F','verano','basico',400,0.987,'2026-01-01'), ('1F','verano','intermedio_bajo',500,1.245,'2026-01-01'), ('1F','verano','intermedio_alto',650,3.296,'2026-01-01'), ('1F','verano','excedente',999999,4.400,'2026-01-01'),
 ('1F','fuera_verano','basico',100,0.987,'2026-01-01'), ('1F','fuera_verano','intermedio_bajo',225,1.245,'2026-01-01'), ('1F','fuera_verano','intermedio_alto',450,3.296,'2026-01-01'), ('1F','fuera_verano','excedente',999999,4.400,'2026-01-01');

-- DAC: precio único (el "castigo" por consumo alto).
INSERT INTO tramos (tarifa_clave, temporada, tramo, limite_kwh, precio_mxn, validez_desde) VALUES
 ('DAC','verano','excedente',999999,6.625,'2026-01-01'),
 ('DAC','fuera_verano','excedente',999999,6.625,'2026-01-01');

-- Umbral DAC = límite del tramo "intermedio alto" de cada tarifa (promedio mensual 12 meses).
INSERT INTO umbral_dac (tarifa_clave, promedio_kwh_mensual) VALUES
 ('1A',450), ('1B',500), ('1C',575), ('1D',625), ('1E',625), ('1F',650);

INSERT INTO regiones (estado, ciudad, tarifa_clave, hsp, verano_inicio_mes, verano_fin_mes) VALUES
 ('Nuevo León','Monterrey','1A',5.9,5,10),
 ('Baja California','Mexicali','1E',6.2,5,10),
 ('Sonora','Hermosillo','1E',6.5,5,10),
 ('Yucatán','Mérida','1F',5.8,4,10),
 ('Coahuila','Torreón','1B',6.3,5,10),
 ('Chihuahua','Ciudad Juárez','1A',6.4,6,9),
 ('Sinaloa','Culiacán','1C',6.4,4,10),
 ('Quintana Roo','Cancún','1F',5.7,4,10),
 ('Tabasco','Villahermosa','1F',5.5,3,11),
 ('Ciudad de México','Ciudad de México','1A',5.6,5,9),
 ('Jalisco','Guadalajara','1A',5.8,5,10),
 ('Veracruz','Veracruz','1D',5.5,4,10),
 ('Tamaulipas','Tampico','1C',5.8,4,10);

INSERT INTO instaladores (nombre, ciudad, estados_servicio, panel_marca, panel_potencia_w, inversor, garantia_anios, certificaciones, precio_kwp_mxn, rating) VALUES
 ('Sol Norteño','Hermosillo', JSON_ARRAY('Sonora','Baja California','Sinaloa'), 'Tier 1 monocristalino', 550, 'String inversor (Growatt)', 25, 'FIDE, ANCE', 24500, 4.8),
 ('Solar Bajío','León', JSON_ARRAY('Jalisco','Guanajuato','Ciudad de México'), 'Tier 1 monocristalino', 550, 'Microinversor (Enphase)', 25, 'FIDE, ANCE', 29800, 4.6),
 ('Energía Península','Mérida', JSON_ARRAY('Yucatán','Quintana Roo','Campeche'), 'Tier 1 policristalino', 450, 'String inversor (Growatt)', 20, 'FIDE', 23800, 4.3),
 ('MTY Solar Pro','Monterrey', JSON_ARRAY('Nuevo León','Coahuila','Tamaulipas'), 'Tier 1 monocristalino', 550, 'Híbrido (con respaldo)', 25, 'FIDE, ANCE', 31500, 4.9);
