import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    // Scaffold tolerant-connect: boot without a DB so health/MCP stay usable;
    // DB-backed routes fail per-request until MySQL is up.
    try {
      await this.$connect();
    } catch (e) {
      console.warn(`[prisma] connect failed (continuing without DB): ${(e as Error).message}`);
    }
  }
  async onModuleDestroy() { await this.$disconnect(); }
}
