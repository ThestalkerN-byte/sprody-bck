import { Module } from '@nestjs/common';
import { TorneosController } from './torneos.controller.js';

@Module({
  controllers: [TorneosController],
})
export class TorneosModule {}
