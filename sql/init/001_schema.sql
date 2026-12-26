-- SCTO — esquema inicial (MySQL 8.4)
-- Convenciones: snake_case, soft deletes, tenant_id en tablas de negocio.

CREATE TABLE IF NOT EXISTS tarifas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  clave VARCHAR(8) NOT NULL UNIQUE, -- 1A, 1B, 1C, 1D, 1E, 1F, DAC, PDBT
  tipo ENUM('domestica','comercial') NOT NULL,
  descripcion_es VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL
);

-- Bracket tarifario. Los valores cambian cada año: TODO release debe verificarlos.
-- validez_desde permite historizar (para el promedio móvil de DAC del pasado).
CREATE TABLE IF NOT EXISTS tramos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tarifa_clave VARCHAR(8) NOT NULL,
  temporada ENUM('verano','fuera_verano') NOT NULL,
  tramo ENUM('basico','intermedio_bajo','intermedio_alto','excedente') NOT NULL,
  limite_kwh DECIMAL(8,2) NOT NULL,      -- límite acumulado del tramo (kWh/mes)
  precio_mxn DECIMAL(10,4) NOT NULL,     -- $/kWh vigente
  validez_desde DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tramo (tarifa_clave, temporada, tramo, validez_desde)
);

-- Umbral DAC: promedio móvil mensual (12 meses) que dispara la reclasificación.
CREATE TABLE IF NOT EXISTS umbral_dac (
  tarifa_clave VARCHAR(8) PRIMARY KEY,   -- tarifa BASE (1A..1F)
  promedio_kwh_mensual DECIMAL(8,2) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Estado/ciudad → tarifa asignada, temporada de verano y Horas Solar Pico (HSP)
CREATE TABLE IF NOT EXISTS regiones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  estado VARCHAR(60) NOT NULL,
  ciudad VARCHAR(60) NOT NULL,
  tarifa_clave VARCHAR(8) NOT NULL,
  hsp DECIMAL(4,2) NOT NULL,             -- horas solar pico promedio anual
  verano_inicio_mes TINYINT NOT NULL,    -- 1..12 (puede cruzar año: 11..3)
  verano_fin_mes TINYINT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_region (estado, ciudad)
);

CREATE TABLE IF NOT EXISTS hogares (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,                -- hogares ES el tenant (autoid); regla: tenant_id = id
  nombre VARCHAR(120) NOT NULL,
  region_id INT NOT NULL,
  tarifa_clave VARCHAR(8) NOT NULL,      -- la actual (puede pasar a DAC)
  en_dac TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  KEY idx_hogares_tenant (tenant_id)
);

CREATE TABLE IF NOT EXISTS recibos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  transaction_no VARCHAR(40) NOT NULL,
  periodo_inicio DATE NOT NULL,
  periodo_fin DATE NOT NULL,
  consumo_kwh DECIMAL(10,2) NOT NULL,
  monto_mxn DECIMAL(10,2) NOT NULL,
  generado_solar_kwh DECIMAL(10,2) NOT NULL DEFAULT 0,
  es_bimestral TINYINT(1) NOT NULL DEFAULT 1,
  status ENUM('activo','anulado') NOT NULL DEFAULT 'activo',
  row_version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by VARCHAR(60) NOT NULL DEFAULT 'sistema',
  updated_by VARCHAR(60) NOT NULL DEFAULT 'sistema',
  deleted_at TIMESTAMP NULL,
  KEY idx_recibos_tenant_periodo (tenant_id, periodo_inicio)
);

CREATE TABLE IF NOT EXISTS instaladores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  ciudad VARCHAR(60) NOT NULL,
  estados_servicio JSON NOT NULL,        -- ["Sonora", "Baja California", ...]
  panel_marca VARCHAR(80),
  panel_potencia_w INT,
  inversor VARCHAR(80),
  garantia_anios INT NOT NULL DEFAULT 25,
  certificaciones VARCHAR(255) NOT NULL, -- "FIDE, ANCE"
  precio_kwp_mxn INT NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 4.5,
  status ENUM('activo','inactivo') NOT NULL DEFAULT 'activo',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL
);

CREATE TABLE IF NOT EXISTS cotizaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  transaction_no VARCHAR(40) NOT NULL,
  instalador_id INT NOT NULL,
  contexto_json JSON NOT NULL,           -- snapshot: tarifa, consumo, estado del semáforo
  status ENUM('solicitada','en_proceso','entregada','cancelada') NOT NULL DEFAULT 'solicitada',
  row_version INT NOT NULL DEFAULT 1,
  processed_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by VARCHAR(60) NOT NULL DEFAULT 'sistema',
  updated_by VARCHAR(60) NOT NULL DEFAULT 'sistema',
  deleted_at TIMESTAMP NULL,
  KEY idx_cotizaciones_tenant (tenant_id)
);
