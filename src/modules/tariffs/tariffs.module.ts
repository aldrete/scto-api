import { Module } from '@nestjs/common';
import { TariffService } from './tariff.service.js';
import { TariffsController } from './tariffs.controller.js';

@Module({
  controllers: [TariffsController],
  providers: [TariffService],
  exports: [TariffService],
})
export class TariffsModule {}
