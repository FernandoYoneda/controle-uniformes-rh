import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import {
  CreateUniformBatchDto,
} from './create-uniform-batch.dto';

describe('CreateUniformBatchDto - validacao de atendimentos', () => {
  const uuid = '550e8400-e29b-41d4-a716-446655440000';

  const validBatch = () => ({
    employeeId: uuid,
    type: 'DELIVERY',
    deliveryReason: 'ADMISSION',
    items: [
      {
        variantId: uuid,
        quantity: 1,
        condition: 'NEW',
      },
    ],
  });

  async function errorsOf(data: Record<string, unknown>) {
    const dto = plainToInstance(CreateUniformBatchDto, data);
    return validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  }

  it('aceita uma entrega valida', async () => {
    expect(await errorsOf(validBatch())).toHaveLength(0);
  });

  it('rejeita UUID invalido do colaborador', async () => {
    expect(
      await errorsOf({ ...validBatch(), employeeId: 'invalido' }),
    ).not.toHaveLength(0);
  });

  it('rejeita tipo de atendimento invalido', async () => {
    expect(
      await errorsOf({ ...validBatch(), type: 'PURCHASE' }),
    ).not.toHaveLength(0);
  });

  it('rejeita quantidade zero', async () => {
    const data = validBatch();
    data.items[0].quantity = 0;

    expect(await errorsOf(data)).not.toHaveLength(0);
  });

  it('rejeita quantidade negativa', async () => {
    const data = validBatch();
    data.items[0].quantity = -1;

    expect(await errorsOf(data)).not.toHaveLength(0);
  });

  it('rejeita quantidade decimal', async () => {
    const data = validBatch();
    data.items[0].quantity = 1.5;

    expect(await errorsOf(data)).not.toHaveLength(0);
  });

  it('rejeita condicao de uniforme invalida', async () => {
    const data = validBatch();
    data.items[0].condition = 'DAMAGED';

    expect(await errorsOf(data)).not.toHaveLength(0);
  });

  it('rejeita atendimento sem itens', async () => {
    expect(
      await errorsOf({ ...validBatch(), items: [] }),
    ).not.toHaveLength(0);
  });

  it('rejeita atendimento com mais de 30 itens', async () => {
    const data = validBatch();

    expect(
      await errorsOf({
        ...data,
        items: Array.from({ length: 31 }, () => ({
          variantId: uuid,
          quantity: 1,
          condition: 'NEW',
        })),
      }),
    ).not.toHaveLength(0);
  });

  it('rejeita campo nao permitido', async () => {
    expect(
      await errorsOf({
        ...validBatch(),
        approvedBy: 'usuario-nao-autorizado',
      }),
    ).not.toHaveLength(0);
  });
});