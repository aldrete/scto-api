import { Module } from '@nestjs/common';
import { UseGuards } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { ApiKeyGuard } from '../common/apikey.guard.js';
import { Public } from '../common/public.decorator.js';
import { TariffsModule } from '../modules/tariffs/tariffs.module.js';
import { SimulationModule } from '../modules/simulation/simulation.module.js';
import { TariffsTools } from './tariffs.tools.js';
import { SimulationTools } from './simulation.tools.js';
import { EndpointToolsService } from './endpoint-tools.service.js';

// MCP transport: Streamable HTTP at /mcp (stateless, scales behind Caddy) from the same Nest app.
// Auth: session AuthGuard is bypassed via @Public(); ApiKeyGuard (bearer MCP_API_KEY) applies instead.
@Module({
  imports: [
    TariffsModule,
    SimulationModule,
    McpModule.forRoot({
      name: 'scto',
      version: '0.1.0',
      instructions:
        'SCTO (Solar & CFE Tariff Optimizer): read-only tools for CFE tariff lookup, residential bill simulation by tramos, consumption semaforo (DAC risk), solar ROI under NETMED, and scenario comparison. All tools are idempotent reads; results are estimates from versioned seed data (see catalogVersion fields).',
      decorators: [Public(), UseGuards(ApiKeyGuard)],
    }),
  ],
  providers: [TariffsTools, SimulationTools, EndpointToolsService],
  exports: [EndpointToolsService],
})
export class McpServerModule {}
