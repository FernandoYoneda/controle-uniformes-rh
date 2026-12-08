-- AlterTable
ALTER TABLE "uniform_stock_movements" ADD COLUMN     "purchaseBatchId" TEXT;

-- CreateTable
CREATE TABLE "uniform_purchase_batches" (
    "id" TEXT NOT NULL,
    "status" "UniformMovementStatus" NOT NULL DEFAULT 'PENDING',
    "requestedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "uniform_purchase_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "uniform_purchase_batches_status_createdAt_idx" ON "uniform_purchase_batches"("status", "createdAt");

-- CreateIndex
CREATE INDEX "uniform_stock_movements_purchaseBatchId_idx" ON "uniform_stock_movements"("purchaseBatchId");

-- AddForeignKey
ALTER TABLE "uniform_stock_movements" ADD CONSTRAINT "uniform_stock_movements_purchaseBatchId_fkey" FOREIGN KEY ("purchaseBatchId") REFERENCES "uniform_purchase_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
