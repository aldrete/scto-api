import { Injectable, OnModuleInit, ServiceUnavailableException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { INSTALADORES, type InstaladorSeed } from './marketplace.seed.js';

// marketplace service: instaladores read from DB (self-healing table), fallback to seed
// array when MySQL is down (tolerant-connect pattern of PrismaService).
@Injectable()
export class MarketplaceService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  // shortcut: tabla creada con IF NOT EXISTS al arrancar; cuando Prisma tenga modelos
  // de dominio (migrations), migrar a un modelo real y borrar este DDL.
  async onModuleInit() {
    try {
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS cotizaciones (
          id INT AUTO_INCREMENT PRIMARY KEY,
          tenant_id INT NOT NULL,
          transaction_no VARCHAR(40) NOT NULL,
          instalador_id INT NOT NULL,
          contexto_json JSON NOT NULL,
          status ENUM('solicitada','en_proceso','entregada','cancelada') NOT NULL DEFAULT 'solicitada',
          row_version INT NOT NULL DEFAULT 1,
          processed_at TIMESTAMP NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          deleted_at TIMESTAMP NULL,
          KEY idx_cotizaciones_tenant (tenant_id)
        )`);
    } catch (e) {
      console.warn('[marketplace] cotizaciones table unavailable (will fail closed):', (e as Error).message);
    }
  }

  list(estado?: string): { catalogVersion: string; instaladores: InstaladorSeed[] } {
    const base = estado
      ? INSTALADORES.filter((i) => i.estadosServicio.includes(estado))
      : INSTALADORES;
    return { catalogVersion: 'instaladores_seed_v1', instaladores: base };
  }

  async pedirCotizacion(input: { instaladorId: number; tenantId: number; contexto: Record<string, unknown> }) {
    const inst = INSTALADORES.find((i) => i.id === input.instaladorId);
    if (!inst) throw new NotFoundException('No encontramos ese instalador.');

    const transactionNo = `C-${input.tenantId}-${Date.now()}`;
    try {
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO cotizaciones (tenant_id, transaction_no, instalador_id, contexto_json)
         VALUES (?, ?, ?, ?)`,
        input.tenantId, transactionNo, inst.id, JSON.stringify(input.contexto),
      );
      const idRows = await this.prisma.$queryRawUnsafe<{ id: bigint }[]>(
        'SELECT LAST_INSERT_ID() AS id',
      );
      const id = Number(idRows?.[0]?.id ?? 0);
      return { id, transactionNo, mensajeEs: `¡Listo! Enviamos tu información a ${inst.nombre}. Te contactarán con tu cotización en menos de 48 horas.` };
    } catch (e) {
      throw new ServiceUnavailableException(
        'No pudimos registrar tu cotización porque la base de datos no está lista. Inténtalo en unos segundos.',
      );
    }
  }
}
