import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { UniformBatchesService } from '../src/uniform-stock-movements/uniform-batches.service';
import { CreateUniformBatchDto } from '../src/uniform-stock-movements/dto/create-uniform-batch.dto';

const EMPLOYEE_ID = '00000000-0000-4000-8000-000000000102';
const VARIANT_M = '00000000-0000-4000-8000-000000000106';
const VARIANT_G = '00000000-0000-4000-8000-000000000107';

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('SEGURANCA: DATABASE_URL nao configurada.');
  }

  const url = new URL(connectionString);

  if (
    url.protocol !== 'postgresql:' ||
    url.hostname !== '127.0.0.1' ||
    url.port !== '5437' ||
    url.pathname !== '/controle_uniformes_test' ||
    url.searchParams.get('schema') !== 'public' ||
    url.username !== 'uniformes_test'
  ) {
    throw new Error('SEGURANCA: conexao fora do banco de testes. Execucao bloqueada.');
  }

  console.log('SEGURANCA: PostgreSQL de testes validado na porta 5437.');

  const prisma = new PrismaService();

  try {
    await prisma.$connect();

    const before = await prisma.uniformVariant.findMany({
      where: { id: { in: [VARIANT_M, VARIANT_G] } },
    });

    const stockM = before.find((variant) => variant.id === VARIANT_M);
    const stockG = before.find((variant) => variant.id === VARIANT_G);

    if (
      before.length !== 2 ||
      stockM?.stockNew !== 10 ||
      stockG?.stockNew !== 1
    ) {
      throw new Error('Estoque inicial inesperado. Teste interrompido.');
    }

    const countBefore = await prisma.uniformServiceBatch.count({
      where: { employeeId: EMPLOYEE_ID },
    });

    const movementsBefore = await prisma.uniformStockMovement.count({
      where: { employeeId: EMPLOYEE_ID },
    });

    if (countBefore !== 0 || movementsBefore !== 0) {
      throw new Error('Ja existem atendimentos ou movimentacoes de teste.');
    }

    console.log('ANTES: M=10, G=1, atendimentos=0, movimentacoes=0.');

    const service = new UniformBatchesService(prisma);

    const dto: CreateUniformBatchDto = {
      employeeId: EMPLOYEE_ID,
      type: 'DELIVERY',
      deliveryReason: 'ADMISSION',
      notes: 'Teste automatizado de rollback CASABELLA',
      items: [
        { variantId: VARIANT_M, quantity: 2, condition: 'NEW' },
        { variantId: VARIANT_G, quantity: 2, condition: 'NEW' },
      ],
    };

    let expectedFailure = false;

    try {
      await service.create(dto, 'usuario-teste-rollback');

    } catch (error) {
      if (
        error instanceof BadRequestException &&
        error.message.includes('Estoque insuficiente')
      ) {
        expectedFailure = true;
        console.log('Falha esperada no segundo item: estoque insuficiente.');
      } else {
        throw error;
      }
    }

    if (!expectedFailure) {
      throw new Error('A entrega nao falhou como esperado.');
    }

    const after = await prisma.uniformVariant.findMany({
      where: { id: { in: [VARIANT_M, VARIANT_G] } },
    });

    const finalM = after.find((variant) => variant.id === VARIANT_M);
    const finalG = after.find((variant) => variant.id === VARIANT_G);

    const batchesAfter = await prisma.uniformServiceBatch.count({
      where: { employeeId: EMPLOYEE_ID },
    });

    const movementsAfter = await prisma.uniformStockMovement.count({
      where: { employeeId: EMPLOYEE_ID },
    });

    console.log(
      `DEPOIS: M=${finalM?.stockNew}, G=${finalG?.stockNew}, ` +
      `atendimentos=${batchesAfter}, movimentacoes=${movementsAfter}.`,
    );

    if (
      finalM?.stockNew !== 10 ||
      finalG?.stockNew !== 1 ||
      batchesAfter !== 0 ||
      movementsAfter !== 0
    ) {
      throw new Error('FALHA: rollback nao preservou os dados esperados.');
    }

    console.log('SUCESSO: rollback real confirmado no PostgreSQL de testes.');

  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('TESTE FALHOU:', error);
  process.exitCode = 1;
});
