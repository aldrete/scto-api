import { Module } from '@nestjs/common';
import { RecibosController } from './recibos.controller.js';
import { RecibosService } from './recibos.service.js';

@Module({
  controllers: [RecibosController],
  providers: [RecibosService],
})
export class RecibosModule {}
