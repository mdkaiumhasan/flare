import { Controller, Get, Header } from '@nestjs/common';
import { TelemetryService } from './telemetry.js';

@Controller()
export class HealthController {
  constructor(private readonly telemetry: TelemetryService) {}

  @Get('healthz')
  healthCheck() {
    return {
      status: 'ok',
      service: 'flare-core-api',
      plane: 'business-control-plane',
      runtime: 'nestjs-fastify',
    };
  }

  @Get('metrics')
  @Header('content-type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics(): string {
    return this.telemetry.renderPrometheusMetrics();
  }
}
