import { Module } from '@nestjs/common';
import { SerendipityController } from './serendipity.controller.js';
import { SerendipityService } from './serendipity.service.js';

@Module({
  controllers: [SerendipityController],
  providers: [SerendipityService],
  exports: [SerendipityService],
})
export class SerendipityModule {}
