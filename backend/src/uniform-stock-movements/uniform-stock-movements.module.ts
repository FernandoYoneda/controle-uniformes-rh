import { Module } from '@nestjs/common';

import { UniformStockMovementsService } from './uniform-stock-movements.service';
import { UniformStockMovementsController } from './uniform-stock-movements.controller';
import { UniformReceiptsService } from './uniform-receipts.service';
import { UniformBatchesService } from './uniform-batches.service';
import { UniformPurchaseBatchesService } from './uniform-purchase-batches.service';

@Module({
  controllers: [UniformStockMovementsController],
  providers: [
    UniformStockMovementsService,
    UniformReceiptsService,
    UniformBatchesService,
    UniformPurchaseBatchesService,
  ],
})
export class UniformStockMovementsModule {}
