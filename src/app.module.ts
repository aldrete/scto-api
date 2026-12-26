import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from './common/prisma.service.js';
import { AuthGuard } from './common/auth.guard.js';
import { ApiKeyGuard } from './common/apikey.guard.js';
import { RolesGuard } from './common/roles.guard.js';
import { RateLimitInterceptor } from './common/rate-limit.interceptor.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { AuditService } from './common/audit.service.js';
import { HealthController } from './health.controller.js';
import { TariffsModule } from './modules/tariffs/tariffs.module.js';
import { SimulationModule } from './modules/simulation/simulation.module.js';
import { McpServerModule } from './mcp/mcp.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TariffsModule,
    SimulationModule,
    McpServerModule,
  ],
  controllers: [HealthController],
  providers: [
    PrismaService,
    AuditService,
    ApiKeyGuard,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: RateLimitInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
