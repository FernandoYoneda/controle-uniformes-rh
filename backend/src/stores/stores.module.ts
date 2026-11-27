import { Module } from '@nestjs/common';

import { StoresService } from './stores.service';
import { StoresImportService } from './stores-import.service';
import { StoresController } from './stores.controller';

@Module({
  controllers: [StoresController],
  providers: [
    StoresService,
    StoresImportService,
  ],
})
export class StoresModule {}
