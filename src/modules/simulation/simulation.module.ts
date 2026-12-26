import { Module } from '@nestjs/common';
import { TariffsModule } from '../tariffs/tariffs.module.js';
import { SimulationService } from './simulation.service.js';
import { SimulationController } from './simulation.controller.js';

@Module({
  imports: [TariffsModule],
  controllers: [SimulationController],
  providers: [SimulationService],
  exports: [SimulationService],
})
export class SimulationModule {}
