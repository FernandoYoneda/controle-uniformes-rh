-- CreateTable
CREATE TABLE "employee_transfers" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "fromStoreId" TEXT NOT NULL,
    "fromStoreNumber" TEXT NOT NULL,
    "fromStoreName" TEXT NOT NULL,
    "toStoreId" TEXT NOT NULL,
    "toStoreNumber" TEXT NOT NULL,
    "toStoreName" TEXT NOT NULL,
    "performedById" TEXT NOT NULL,
    "performedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_transfers_employeeId_createdAt_idx" ON "employee_transfers"("employeeId", "createdAt");

-- CreateIndex
CREATE INDEX "employee_transfers_fromStoreId_idx" ON "employee_transfers"("fromStoreId");

-- CreateIndex
CREATE INDEX "employee_transfers_toStoreId_idx" ON "employee_transfers"("toStoreId");

-- CreateIndex
CREATE INDEX "employee_transfers_performedById_idx" ON "employee_transfers"("performedById");

-- AddForeignKey
ALTER TABLE "employee_transfers" ADD CONSTRAINT "employee_transfers_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_transfers" ADD CONSTRAINT "employee_transfers_fromStoreId_fkey" FOREIGN KEY ("fromStoreId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_transfers" ADD CONSTRAINT "employee_transfers_toStoreId_fkey" FOREIGN KEY ("toStoreId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_transfers" ADD CONSTRAINT "employee_transfers_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

