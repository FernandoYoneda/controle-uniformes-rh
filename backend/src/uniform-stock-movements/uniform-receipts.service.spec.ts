import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import {
  UniformMovementStatus,
  UniformMovementType,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UniformReceiptsService } from './uniform-receipts.service';

describe('UniformReceiptsService - PDFs reais sem banco de dados', () => {
  const findMovement = jest.fn();
  const findBatch = jest.fn();
  const prisma = {
    uniformStockMovement: { findUnique: findMovement },
    uniformServiceBatch: { findUnique: findBatch },
  } as unknown as PrismaService;
  const service = new UniformReceiptsService(prisma);

  const employee = {
    id: 'colaborador-1',
    name: 'Maria Teste',
    registration: 'MAT-900',
    store: { id: 'loja-atual', number: '999', name: 'Loja Atual' },
  };

  function movement(type: 'delivery' | 'return', overrides: Record<string, unknown> = {}) {
    return {
      id: 'movimento-1',
      employeeId: employee.id,
      employee,
      variant: {
        product: { code: 'UNI-101', name: 'Camiseta CASABELLA' },
        size: { name: 'M' },
      },
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
      type: type === 'delivery' ? UniformMovementType.DELIVERY : UniformMovementType.RETURN,
      status: UniformMovementStatus.APPROVED,
      storeIdAtMovement: 'loja-antiga',
      storeNumberAtMovement: '012',
      storeNameAtMovement: 'Loja Historica',
      quantity: 2,
      condition: 'NEW',
      deliveryReason: 'ADMISSION',
      returnCondition: 'USED',
      notes: null,
      ...overrides,
    };
  }

  async function readPdf(pdf: Buffer): Promise<string> {
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    const parser = new PDFParse({ data: new Uint8Array(pdf) });
    try {
      const result = await parser.getText();
      return result.text.replace(/\s+/g, ' ').trim();
    } finally {
      await parser.destroy();
    }
  }

  beforeEach(() => {
    findMovement.mockReset();
    findBatch.mockReset();
  });

  it('entrega individual mostra a loja historica, nunca a atual', async () => {
    findMovement.mockResolvedValue(movement('delivery'));
    const text = await readPdf(await service.generateReceipt('movimento-1', 'delivery'));
    expect(text).toContain('CASABELLA');
    expect(text).toContain('Maria Teste');
    expect(text).toContain('MAT-900');
    expect(text).toContain('Loja Historica');
    expect(text).toContain('012');
    expect(text).not.toContain('Loja Atual');
    expect(text).not.toContain('999');
    expect(text).toContain('UNI-101');
    expect(text).toContain('Camiseta CASABELLA');
    expect(text).toContain('Assinatura do colaborador');
  });

  it('devolucao individual preserva loja historica', async () => {
    findMovement.mockResolvedValue(movement('return'));
    const text = await readPdf(await service.generateReceipt('movimento-1', 'return'));
    expect(text).toContain('Loja Historica');
    expect(text).not.toContain('Loja Atual');
    expect(text).toContain('Usado');
    expect(text).toContain('Assinatura do colaborador');
  });

  it('nao inventa loja historica para movimentacoes antigas sem snapshot', async () => {
    findMovement.mockResolvedValue(movement('delivery', {
      storeIdAtMovement: null,
      storeNumberAtMovement: null,
      storeNameAtMovement: null,
    }));
    const text = await readPdf(await service.generateReceipt('movimento-1', 'delivery'));
    expect(text).toContain('Não informada');
    expect(text).toContain('Não informado');
    expect(text).not.toContain('Loja Atual');
  });

  it('comprovante em lote exibe loja historica do atendimento', async () => {
    findBatch.mockResolvedValue({
      id: 'atendimento-1',
      employeeId: employee.id,
      employee,
      storeNumber: '012',
      storeName: 'Loja Historica',
      type: UniformMovementType.DELIVERY,
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
      notes: null,
      movements: [movement('delivery')],
    });
    const text = await readPdf(await service.generateBatchReceipt('atendimento-1', 'delivery'));
    expect(text).toContain('Loja Historica');
    expect(text).toContain('012');
    expect(text).not.toContain('Loja Atual');
    expect(text).toContain('UNI-101');
    expect(text).toContain('TOTAL: 2 UNIDADE(S)');
    expect(text).toContain('Assinatura do colaborador');
  });

  it('recusa comprovante para movimentacao nao aprovada', async () => {
    findMovement.mockResolvedValue(movement('delivery', { status: UniformMovementStatus.PENDING }));
    await expect(service.generateReceipt('movimento-1', 'delivery'))
      .rejects.toThrow(BadRequestException);
  });

  it('recusa comprovante para movimentacao inexistente', async () => {
    findMovement.mockResolvedValue(null);
    await expect(service.generateReceipt('inexistente', 'delivery'))
      .rejects.toThrow(NotFoundException);
  });

  it('recusa lote com movimentacao nao aprovada', async () => {
    findBatch.mockResolvedValue({
      id: 'atendimento-1',
      employeeId: employee.id,
      employee,
      type: UniformMovementType.DELIVERY,
      movements: [movement('delivery', { status: UniformMovementStatus.PENDING })],
    });
    await expect(service.generateBatchReceipt('atendimento-1', 'delivery'))
      .rejects.toThrow(BadRequestException);
  });
});
