import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(action: string, entityType: string, entityId: string | null, actorId: string | null, before?: unknown, after?: unknown) {
    await this.prisma.auditLog.create({
      data: { action, entityType, entityId, actorId, before: before as any, after: after as any },
    });
  }
}
