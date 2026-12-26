import { Controller, Get } from '@nestjs/common';
import { Public } from './common/public.decorator.js';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok', service: 'scto-api', ts: new Date().toISOString() };
  }
}
