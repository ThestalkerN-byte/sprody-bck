import { Module } from '@nestjs/common';
import { ConnectionManager } from './connectionManager.js';

@Module({
  providers: [ConnectionManager],
  exports: [ConnectionManager],
})
export class DatabaseModule {}
