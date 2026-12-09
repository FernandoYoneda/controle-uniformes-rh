import { BadRequestException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from './reports.service';

/**
 * Os dados retornados pelo Prisma sao simulados. Nenhum teste conecta ao banco.
 * Os arquivos XLSX sao gerados pelo servico real e reabertos com ExcelJS.
 */
describe('ReportsService - arquivos Excel reais sem banco de dados', () => {
  const variant = {
    id: 'variant-1',
    productId: '11111111-1111-4111-8111-111111111111',
    product: { code: 'CAM-001', name: 'Camiseta CASABELLA' },
    size: { name: 'M' },
  };
  const oldStoreId = '22222222-2222-4222-8222-222222222222';
  const otherStoreId = '33333333-3333-4333-8333-333333333333';
  const employee = {
    name: 'Colaborador Teste',
    registration: 'MAT-100',
    store: { id: otherStoreId, number: '99', name: 'Loja Atual' },
  };
  const createdAt = new Date('2026-11-15T15:00:00.000Z');

  let service: ReportsService;
  let findMovements: jest.Mock;
  let findVariants: jest.Mock;

  beforeEach(() => {
    findMovements = jest.fn().mockResolvedValue([]);
    findVariants = jest.fn().mockResolvedValue([]);
    service = new ReportsService({
      uniformStockMovement: { findMany: findMovements },
      uniformVariant: { findMany: findVariants },
    } as unknown as PrismaService);
  });

  async function readWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    return workbook;
  }

  it('exporta estoque por tamanho e soma quantidades e valores', async () => {
    findVariants.mockResolvedValueOnce([
      {
        ...variant,
        stockNew: 3,
        stockUsed: 2,
        stockDiscarded: 1,
        averageCost: '12.50',
      },
    ]);

    const workbook = await readWorkbook(await service.generateStockReport());
    const sheet = workbook.getWorksheet('Estoque de Uniformes');
    expect(sheet).toBeDefined();
    expect(sheet!.getRow(2).getCell(1).value).toBe('CAM-001');
    expect(sheet!.getRow(2).getCell(3).value).toBe('M');
    expect(sheet!.getRow(2).getCell(4).value).toBe(3);
    expect(sheet!.getRow(2).getCell(5).value).toBe(2);
    expect(sheet!.getRow(2).getCell(6).value).toBe(5);
    expect(sheet!.getRow(2).getCell(9).value).toBe(62.5);
    expect(sheet!.getRow(3).getCell(1).value).toBe('TOTAL');
    expect(sheet!.getRow(3).getCell(9).value).toBe(62.5);
  });

  it('entregas preservam a loja historica e filtram pela loja da movimentacao', async () => {
    findMovements.mockResolvedValueOnce([
      {
        id: 'delivery-1',
        type: 'DELIVERY',
        status: 'APPROVED',
        createdAt,
        employee,
        variant,
        storeIdAtMovement: oldStoreId,
        storeNumberAtMovement: '01',
        storeNameAtMovement: 'Loja Historica',
        quantity: 2,
        condition: 'NEW',
        deliveryReason: 'ADMISSION',
        unitCost: '10.25',
        notes: '',
      },
    ]);

    const workbook = await readWorkbook(
      await service.generateDeliveriesReport('2026-11-01', '2026-11-30', oldStoreId),
    );
    const sheet = workbook.getWorksheet('Entregas de Uniformes')!;
    expect(sheet.getRow(2).getCell(4).value).toBe('01');
    expect(sheet.getRow(2).getCell(5).value).toBe('Loja Historica');
    expect(sheet.getRow(2).getCell(14).value).toBe(20.5);
    expect(sheet.getRow(3).getCell(14).value).toBe(20.5);

    const where = findMovements.mock.calls[0][0].where;
    expect(where.storeIdAtMovement).toBe(oldStoreId);
    expect(where.employee).toBeUndefined();
    expect(where.createdAt.gte).toEqual(new Date('2026-11-01T03:00:00.000Z'));
    expect(where.createdAt.lte).toEqual(new Date('2026-12-01T02:59:59.999Z'));
  });

  it('entregas antigas nao recebem a loja atual como historica', async () => {
    findMovements.mockResolvedValueOnce([
      {
        id: 'delivery-old',
        createdAt,
        employee,
        variant,
        storeNumberAtMovement: null,
        storeNameAtMovement: null,
        quantity: 1,
        condition: 'USED',
        deliveryReason: 'REPLACEMENT',
        unitCost: null,
        notes: null,
      },
    ]);
    const workbook = await readWorkbook(await service.generateDeliveriesReport());
    const sheet = workbook.getWorksheet('Entregas de Uniformes')!;
    expect(sheet.getRow(2).getCell(4).value).toBe('Nao registrado');
    expect(sheet.getRow(2).getCell(5).value).toBe('Loja historica nao registrada');
    expect(sheet.getRow(2).getCell(14).value).toBeFalsy();
    expect(sheet.getRow(3).getCell(1).value).toBe('TOTAL PARCIAL');
  });

  it('devolucoes calculam retorno ao estoque e descarte separadamente', async () => {
    findMovements.mockResolvedValueOnce([
      {
        id: 'return-1',
        createdAt,
        employee,
        variant,
        storeNumberAtMovement: '01',
        storeNameAtMovement: 'Loja Historica',
        quantity: 2,
        returnCondition: 'USED',
        unitCost: '7.50',
        notes: '',
      },
      {
        id: 'return-2',
        createdAt,
        employee,
        variant,
        storeNumberAtMovement: '01',
        storeNameAtMovement: 'Loja Historica',
        quantity: 1,
        returnCondition: 'DISCARDED',
        unitCost: '7.50',
        notes: '',
      },
    ]);

    const workbook = await readWorkbook(await service.generateReturnsReport());
    const sheet = workbook.worksheets[0];
    expect(sheet).toBeDefined();
    expect(sheet!.getRow(2).getCell(14).value).toBe(15);
    expect(sheet!.getRow(2).getCell(15).value).toBe(0);
    expect(sheet!.getRow(3).getCell(14).value).toBe(0);
    expect(sheet!.getRow(3).getCell(15).value).toBe(7.5);
    expect(sheet!.getRow(4).getCell(9).value).toBe(3);
    expect(sheet!.getRow(4).getCell(14).value).toBe(15);
    expect(sheet!.getRow(4).getCell(15).value).toBe(7.5);
  });

  it('compras contam apenas aprovadas no total financeiro efetivado', async () => {
    findMovements.mockResolvedValueOnce(
      ['APPROVED', 'PENDING', 'REJECTED'].map((status, index) => ({
        id: `purchase-${index}`,
        createdAt,
        variant,
        quantity: 2,
        unitCost: '9.00',
        status,
        approvedAt: status === 'APPROVED' ? createdAt : null,
        rejectedAt: status === 'REJECTED' ? createdAt : null,
        notes: null,
      })),
    );
    const workbook = await readWorkbook(await service.generatePurchasesReport());
    const sheet = workbook.getWorksheet('Compras de Uniformes')!;
    expect(sheet.getRow(2).getCell(9).value).toBe(18);
    expect(sheet.getRow(3).getCell(9).value).toBe(0);
    expect(sheet.getRow(4).getCell(9).value).toBe(0);
    expect(sheet.getRow(5).getCell(7).value).toBe(54);
    expect(sheet.getRow(5).getCell(9).value).toBe(18);
    // As datas do Excel exibem o horario civil de Sao Paulo (UTC-3 em 2026).
    expect(sheet.getRow(2).getCell(1).value).toEqual(new Date('2026-11-15T12:00:00.000Z'));
    expect(sheet.getRow(2).getCell(10).value).toEqual(new Date('2026-11-15T12:00:00.000Z'));
    expect(sheet.getRow(4).getCell(11).value).toEqual(new Date('2026-11-15T12:00:00.000Z'));
  });

  it('descartes somam descarte direto e devolucao descartada', async () => {
    findMovements.mockResolvedValueOnce([
      {
        id: 'discard-1', type: 'DISCARD', createdAt, employee: null,
        variant, quantity: 1, unitCost: '8.00', notes: null,
        storeNumberAtMovement: null, storeNameAtMovement: null,
      },
      {
        id: 'discard-2', type: 'RETURN', createdAt, employee,
        variant, quantity: 2, unitCost: '8.00', notes: null,
        storeNumberAtMovement: '01', storeNameAtMovement: 'Loja Historica',
      },
    ]);
    const workbook = await readWorkbook(await service.generateDiscardsReport());
    const sheet = workbook.getWorksheet('Descartes de Uniformes')!;
    expect(sheet.getRow(2).getCell(5).value).toBe('Nao se aplica');
    expect(sheet.getRow(3).getCell(6).value).toBe('Loja Historica');
    expect(sheet.getRow(4).getCell(10).value).toBe(3);
    expect(sheet.getRow(4).getCell(12).value).toBe(24);
    expect(findMovements.mock.calls[0][0].where.OR).toEqual([
      { type: 'DISCARD' },
      { type: 'RETURN', returnCondition: 'DISCARDED' },
    ]);
  });

  it('rejeita ID de loja invalido antes de consultar o Prisma', async () => {
    await expect(service.generateDeliveriesReport(undefined, undefined, 'invalido'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(findMovements).not.toHaveBeenCalled();
  });

  it('rejeita data invalida antes de consultar o Prisma', async () => {
    await expect(service.generateReturnsReport('2026-02-30'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(findMovements).not.toHaveBeenCalled();
  });

  it('rejeita periodo invertido antes de consultar o Prisma', async () => {
    await expect(service.generatePurchasesReport('2026-12-01', '2026-11-01'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(findMovements).not.toHaveBeenCalled();
  });
});
