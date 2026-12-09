import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import {
  UniformMovementStatus,
  UniformMovementType,
  UniformReturnCondition,
} from '../../generated/prisma/enums';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private validateUuid(value: string | undefined, field: string): void {
    if (
      value &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new BadRequestException(`${field} inválido.`);
    }
  }

  // O banco armazena instantes em UTC. Filtros informados como datas civis
  // devem considerar o dia inteiro no fuso de Sao Paulo, inclusive em datas
  // historicas que tiveram horario de verao.
  private saoPauloParts(date: Date): Record<string, number> {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);

    const result: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        result[part.type] = Number(part.value);
      }
    }
    return result;
  }

  // ExcelJS interpreta Date como relogio UTC, sem fuso associado. Criamos
  // uma data equivalente ao relogio de Sao Paulo apenas para exibicao XLSX.
  // A data original do PostgreSQL permanece intacta.
  private toExcelSaoPaulo(date: Date | null | undefined): Date | null {
    if (!date) return null;
    const parts = this.saoPauloParts(date);
    return new Date(
      Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
        date.getUTCMilliseconds(),
      ),
    );
  }

  private saoPauloDayStart(value: string): Date {
    const midnightUtc = Date.parse(`${value}T00:00:00.000Z`);
    let instant = midnightUtc;

    // Resolve o deslocamento do fuso na propria data desejada (DST historico).
    for (let attempt = 0; attempt < 3; attempt++) {
      const parts = this.saoPauloParts(new Date(instant));
      const localAsUtc = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
        new Date(instant).getUTCMilliseconds(),
      );
      const offset = localAsUtc - instant;
      const adjusted = midnightUtc - offset;
      if (adjusted === instant) break;
      instant = adjusted;
    }
    return new Date(instant);
  }

  private parseDate(
    value: string | undefined,
    field: string,
    endOfDay = false,
  ): Date | undefined {
    if (!value) {
      return undefined;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(
        `${field} deve estar no formato AAAA-MM-DD.`,
      );
    }

    const utcDate = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(utcDate.getTime()) ||
      utcDate.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException(`${field} inválida.`);
    }

    if (!endOfDay) return this.saoPauloDayStart(value);

    // Fim do dia local: primeiro instante do proximo dia menos 1 ms.
    const nextDay = new Date(utcDate.getTime() + 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    return new Date(this.saoPauloDayStart(nextDay).getTime() - 1);
  }

  private roundMoney(value: number): number {
    return Number(value.toFixed(2));
  }

  private addCostWarning(
    worksheet: ExcelJS.Worksheet,
    missingCount: number,
    lastColumn: string,
  ): void {
    if (missingCount === 0) {
      return;
    }

    const row = worksheet.addRow([]);
    worksheet.mergeCells(`A${row.number}:${lastColumn}${row.number}`);
    const cell = row.getCell(1);

    cell.value =
      `ATENÇÃO: ${missingCount} movimentação(ões) sem custo ` +
      'unitário registrado. Os valores financeiros são parciais.';
    cell.font = { bold: true, color: { argb: 'FF9C5700' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFF2CC' },
    };
    cell.alignment = { wrapText: true, vertical: 'middle' };
    row.height = 32;
  }

  private styleHeader(worksheet: ExcelJS.Worksheet): void {
    const header = worksheet.getRow(1);

    header.height = 28;
    header.font = {
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    header.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF17365D' },
    };
    header.alignment = {
      vertical: 'middle',
      horizontal: 'center',
    };

    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  }

  private styleTotalRow(row: ExcelJS.Row): void {
    row.font = { bold: true };
    row.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFDCE6F1' },
    };
  }

  async generateStockReport(productId?: string): Promise<Buffer> {
    this.validateUuid(productId, 'ID do produto');

    const variants = await this.prisma.uniformVariant.findMany({
      where: {
        ...(productId ? { productId } : {}),
      },
      include: {
        product: true,
        size: true,
      },
      orderBy: [
        { product: { code: 'asc' } },
        { size: { sortOrder: 'asc' } },
      ],
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Controle de Uniformes RH';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Estoque de Uniformes');

    worksheet.columns = [
      { header: 'Código', key: 'code', width: 16 },
      { header: 'Produto', key: 'product', width: 38 },
      { header: 'Numeração', key: 'size', width: 18 },
      { header: 'Novos', key: 'stockNew', width: 14 },
      { header: 'Usados', key: 'stockUsed', width: 14 },
      { header: 'Disponível', key: 'available', width: 16 },
      { header: 'Descartados', key: 'discarded', width: 17 },
      { header: 'Custo médio (R$)', key: 'averageCost', width: 21 },
      { header: 'Valor total (R$)', key: 'totalValue', width: 23 },
    ];

    this.styleHeader(worksheet);

    let totalNew = 0;
    let totalUsed = 0;
    let totalAvailable = 0;
    let totalDiscarded = 0;
    let totalValue = 0;

    for (const variant of variants) {
      const available = variant.stockNew + variant.stockUsed;
      const averageCost = Number(variant.averageCost);
      const value = available * averageCost;

      worksheet.addRow({
        code: variant.product.code,
        product: variant.product.name,
        size: variant.size.name,
        stockNew: variant.stockNew,
        stockUsed: variant.stockUsed,
        available,
        discarded: variant.stockDiscarded,
        averageCost,
        totalValue: Number(value.toFixed(2)),
      });

      totalNew += variant.stockNew;
      totalUsed += variant.stockUsed;
      totalAvailable += available;
      totalDiscarded += variant.stockDiscarded;
      totalValue += value;
    }

    const totalRow = worksheet.addRow({
      code: 'TOTAL',
      stockNew: totalNew,
      stockUsed: totalUsed,
      available: totalAvailable,
      discarded: totalDiscarded,
      totalValue: Number(totalValue.toFixed(2)),
    });

    this.styleTotalRow(totalRow);

    worksheet.getColumn('averageCost').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('totalValue').numFmt = '"R$" #,##0.00';

    worksheet.autoFilter = {
      from: 'A1',
      to: `I${Math.max(1, worksheet.rowCount - 1)}`,
    };

    const excelBuffer = await workbook.xlsx.writeBuffer();

    return Buffer.from(excelBuffer);
  }

  async generateDeliveriesReport(
    startDate?: string,
    endDate?: string,
    storeId?: string,
    productId?: string,
  ): Promise<Buffer> {
    this.validateUuid(storeId, 'ID da loja');
    this.validateUuid(productId, 'ID do produto');

    const start = this.parseDate(startDate, 'Data inicial');
    const end = this.parseDate(endDate, 'Data final', true);

    if (start && end && start > end) {
      throw new BadRequestException(
        'A data inicial não pode ser posterior à data final.',
      );
    }

    const movements = await this.prisma.uniformStockMovement.findMany({
      where: {
        type: UniformMovementType.DELIVERY,
        status: UniformMovementStatus.APPROVED,
        ...(start || end
          ? {
              createdAt: {
                ...(start ? { gte: start } : {}),
                ...(end ? { lte: end } : {}),
              },
            }
          : {}),
        // Filtra pela loja capturada na data da movimentacao.
        // Registros antigos sem snapshot permanecem sem atribuicao historica.
        ...(storeId ? { storeIdAtMovement: storeId } : {}),
        ...(productId
          ? {
              variant: {
                is: {
                  productId,
                },
              },
            }
          : {}),
      },
      include: {
        employee: {
          include: {
            store: true,
          },
        },
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Controle de Uniformes RH';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Entregas de Uniformes');

    worksheet.columns = [
      { header: 'Data', key: 'date', width: 16 },
      { header: 'Matrícula', key: 'registration', width: 18 },
      { header: 'Colaborador', key: 'employee', width: 35 },
      { header: 'Nº Loja', key: 'storeNumber', width: 14 },
      { header: 'Loja', key: 'storeName', width: 32 },
      { header: 'Código', key: 'code', width: 16 },
      { header: 'Produto', key: 'product', width: 38 },
      { header: 'Numeração', key: 'size', width: 16 },
      { header: 'Quantidade', key: 'quantity', width: 16 },
      { header: 'Condição', key: 'condition', width: 16 },
      { header: 'Motivo', key: 'reason', width: 20 },
      { header: 'Observações', key: 'notes', width: 45 },
      { header: 'Custo unitário (R$)', key: 'unitCost', width: 23 },
      { header: 'Valor total (R$)', key: 'totalValue', width: 23 },
    ];

    this.styleHeader(worksheet);

    let totalQuantity = 0;
    let totalValue = 0;
    let missingCostCount = 0;

    for (const movement of movements) {
      const reason =
        movement.deliveryReason === 'ADMISSION'
          ? 'Admissão'
          : movement.deliveryReason === 'REPLACEMENT'
            ? 'Reposição'
            : '';

      const unitCost =
        movement.unitCost === null ? null : Number(movement.unitCost);
      const value =
        unitCost === null
          ? null
          : this.roundMoney(movement.quantity * unitCost);

      worksheet.addRow({
        date: this.toExcelSaoPaulo(movement.createdAt),
        registration: movement.employee?.registration ?? '',
        employee: movement.employee?.name ?? '',
        storeNumber: movement.storeNumberAtMovement ?? 'Nao registrado',
        storeName: movement.storeNameAtMovement ?? 'Loja historica nao registrada',
        code: movement.variant.product.code,
        product: movement.variant.product.name,
        size: movement.variant.size.name,
        quantity: movement.quantity,
        condition: movement.condition === 'NEW' ? 'Novo' : 'Usado',
        reason,
        notes: movement.notes ?? '',
        unitCost,
        totalValue: value,
      });

      totalQuantity += movement.quantity;
      if (value === null) {
        missingCostCount++;
      } else {
        totalValue += value;
      }
    }

    const totalRow = worksheet.addRow({
      date: missingCostCount > 0 ? 'TOTAL PARCIAL' : 'TOTAL',
      quantity: totalQuantity,
      totalValue: this.roundMoney(totalValue),
    });

    this.styleTotalRow(totalRow);

    worksheet.getColumn('date').numFmt = 'dd/mm/yyyy';
    worksheet.getColumn('unitCost').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('totalValue').numFmt = '"R$" #,##0.00';

    worksheet.autoFilter = {
      from: 'A1',
      to: `N${Math.max(1, totalRow.number - 1)}`,
    };

    this.addCostWarning(worksheet, missingCostCount, 'N');

    const excelBuffer = await workbook.xlsx.writeBuffer();

    return Buffer.from(excelBuffer);
  }

  async generateReturnsReport(
    startDate?: string,
    endDate?: string,
    storeId?: string,
    productId?: string,
  ): Promise<Buffer> {
    this.validateUuid(storeId, 'ID da loja');
    this.validateUuid(productId, 'ID do produto');

    const start = this.parseDate(startDate, 'Data inicial');
    const end = this.parseDate(endDate, 'Data final', true);

    if (start && end && start > end) {
      throw new BadRequestException(
        'A data inicial não pode ser posterior à data final.',
      );
    }

    const movements = await this.prisma.uniformStockMovement.findMany({
      where: {
        type: UniformMovementType.RETURN,
        status: UniformMovementStatus.APPROVED,
        ...(start || end
          ? {
              createdAt: {
                ...(start ? { gte: start } : {}),
                ...(end ? { lte: end } : {}),
              },
            }
          : {}),
        // Filtra pela loja capturada na data da movimentacao.
        // Registros antigos sem snapshot permanecem sem atribuicao historica.
        ...(storeId ? { storeIdAtMovement: storeId } : {}),
        ...(productId
          ? {
              variant: {
                is: {
                  productId,
                },
              },
            }
          : {}),
      },
      include: {
        employee: {
          include: {
            store: true,
          },
        },
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Controle de Uniformes RH';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Devoluções de Uniformes');

    worksheet.columns = [
      { header: 'Data', key: 'date', width: 16 },
      { header: 'Matrícula', key: 'registration', width: 18 },
      { header: 'Colaborador', key: 'employee', width: 35 },
      { header: 'Nº Loja', key: 'storeNumber', width: 14 },
      { header: 'Loja', key: 'storeName', width: 32 },
      { header: 'Código', key: 'code', width: 16 },
      { header: 'Produto', key: 'product', width: 38 },
      { header: 'Numeração', key: 'size', width: 16 },
      { header: 'Quantidade', key: 'quantity', width: 16 },
      { header: 'Condição da devolução', key: 'returnCondition', width: 26 },
      { header: 'Observações', key: 'notes', width: 45 },
      { header: 'Custo unitário (R$)', key: 'unitCost', width: 23 },
      { header: 'Valor total (R$)', key: 'totalValue', width: 23 },
      {
        header: 'Retorno ao estoque (R$)',
        key: 'returnedToStockValue',
        width: 28,
      },
      {
        header: 'Valor descartado (R$)',
        key: 'discardValue',
        width: 26,
      },
    ];

    this.styleHeader(worksheet);

    let totalQuantity = 0;
    let totalValue = 0;
    let totalReturnedToStockValue = 0;
    let totalDiscardValue = 0;
    let missingCostCount = 0;

    for (const movement of movements) {
      const condition =
        movement.returnCondition === 'DISCARDED'
          ? 'Descartado'
          : movement.returnCondition === 'USED'
            ? 'Usado'
            : '';

      const unitCost =
        movement.unitCost === null ? null : Number(movement.unitCost);
      const value =
        unitCost === null
          ? null
          : this.roundMoney(movement.quantity * unitCost);

      let returnedToStockValue: number | null = null;
      let discardValue: number | null = null;

      if (value !== null) {
        returnedToStockValue =
          movement.returnCondition === 'USED' ? value : 0;
        discardValue =
          movement.returnCondition === 'DISCARDED' ? value : 0;
      }

      worksheet.addRow({
        date: this.toExcelSaoPaulo(movement.createdAt),
        registration: movement.employee?.registration ?? '',
        employee: movement.employee?.name ?? '',
        storeNumber: movement.storeNumberAtMovement ?? 'Nao registrado',
        storeName: movement.storeNameAtMovement ?? 'Loja historica nao registrada',
        code: movement.variant.product.code,
        product: movement.variant.product.name,
        size: movement.variant.size.name,
        quantity: movement.quantity,
        returnCondition: condition,
        notes: movement.notes ?? '',
        unitCost,
        totalValue: value,
        returnedToStockValue,
        discardValue,
      });

      totalQuantity += movement.quantity;

      if (value === null) {
        missingCostCount++;
      } else {
        totalValue += value;
        totalReturnedToStockValue += returnedToStockValue ?? 0;
        totalDiscardValue += discardValue ?? 0;
      }
    }

    const totalRow = worksheet.addRow({
      date: missingCostCount > 0 ? 'TOTAL PARCIAL' : 'TOTAL',
      quantity: totalQuantity,
      totalValue: this.roundMoney(totalValue),
      returnedToStockValue: this.roundMoney(totalReturnedToStockValue),
      discardValue: this.roundMoney(totalDiscardValue),
    });

    this.styleTotalRow(totalRow);

    worksheet.getColumn('date').numFmt = 'dd/mm/yyyy';
    worksheet.getColumn('unitCost').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('totalValue').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('returnedToStockValue').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('discardValue').numFmt = '"R$" #,##0.00';

    worksheet.autoFilter = {
      from: 'A1',
      to: `O${Math.max(1, totalRow.number - 1)}`,
    };

    this.addCostWarning(worksheet, missingCostCount, 'O');

    const excelBuffer = await workbook.xlsx.writeBuffer();

    return Buffer.from(excelBuffer);
  }

  // Compras aprovadas, rejeitadas e pendentes em um unico arquivo.
  // Apenas valores aprovados entram no total financeiro efetivado.
  async generatePurchasesReport(
    startDate?: string,
    endDate?: string,
    productId?: string,
  ): Promise<Buffer> {
    this.validateUuid(productId, 'ID do produto');

    const start = this.parseDate(startDate, 'Data inicial');
    const end = this.parseDate(endDate, 'Data final', true);

    if (start && end && start > end) {
      throw new BadRequestException(
        'A data inicial não pode ser posterior à data final.',
      );
    }

    const purchases = await this.prisma.uniformStockMovement.findMany({
      where: {
        type: UniformMovementType.PURCHASE,
        ...(start || end
          ? {
              createdAt: {
                ...(start ? { gte: start } : {}),
                ...(end ? { lte: end } : {}),
              },
            }
          : {}),
        ...(productId
          ? { variant: { is: { productId } } }
          : {}),
      },
      include: {
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
      },
      orderBy: [
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Controle de Uniformes RH';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Compras de Uniformes');
    worksheet.columns = [
      { header: 'Solicitado em', key: 'date', width: 19 },
      { header: 'Código', key: 'code', width: 18 },
      { header: 'Produto', key: 'product', width: 38 },
      { header: 'Numeração', key: 'size', width: 16 },
      { header: 'Quantidade', key: 'quantity', width: 16 },
      { header: 'Custo unitário (R$)', key: 'unitCost', width: 23 },
      { header: 'Valor solicitado (R$)', key: 'requestedValue', width: 26 },
      { header: 'Situação', key: 'status', width: 18 },
      { header: 'Valor aprovado (R$)', key: 'approvedValue', width: 25 },
      { header: 'Aprovado em', key: 'approvedAt', width: 19 },
      { header: 'Rejeitado em', key: 'rejectedAt', width: 19 },
      { header: 'Observações', key: 'notes', width: 45 },
    ];

    this.styleHeader(worksheet);

    let recordsApproved = 0;
    let recordsRejected = 0;
    let recordsPending = 0;
    let quantityApproved = 0;
    let quantityRejected = 0;
    let quantityPending = 0;
    let requestedTotal = 0;
    let approvedTotal = 0;
    let missingCostCount = 0;

    for (const purchase of purchases) {
      const unitCost =
        purchase.unitCost === null ? null : Number(purchase.unitCost);
      const requestedValue =
        unitCost === null
          ? null
          : this.roundMoney(purchase.quantity * unitCost);
      const approved = purchase.status === UniformMovementStatus.APPROVED;
      const rejected = purchase.status === UniformMovementStatus.REJECTED;
      const pending = purchase.status === UniformMovementStatus.PENDING;

      if (approved) {
        recordsApproved++;
        quantityApproved += purchase.quantity;
      } else if (rejected) {
        recordsRejected++;
        quantityRejected += purchase.quantity;
      } else if (pending) {
        recordsPending++;
        quantityPending += purchase.quantity;
      }

      if (requestedValue === null) {
        missingCostCount++;
      } else {
        requestedTotal += requestedValue;
        if (approved) {
          approvedTotal += requestedValue;
        }
      }

      worksheet.addRow({
        date: this.toExcelSaoPaulo(purchase.createdAt),
        code: purchase.variant.product.code,
        product: purchase.variant.product.name,
        size: purchase.variant.size.name,
        quantity: purchase.quantity,
        unitCost,
        requestedValue,
        status: approved
          ? 'Aprovada'
          : rejected
            ? 'Rejeitada'
            : 'Pendente',
        // Zero significa nenhuma compra efetivada nesse registro;
        // null significa que o valor de uma compra aprovada e desconhecido.
        approvedValue: approved ? requestedValue : 0,
        approvedAt: this.toExcelSaoPaulo(purchase.approvedAt),
        rejectedAt: this.toExcelSaoPaulo(purchase.rejectedAt),
        notes: purchase.notes ?? '',
      });
    }

    const totalRow = worksheet.addRow({
      date: missingCostCount > 0 ? 'TOTAL PARCIAL' : 'TOTAL',
      quantity: purchases.length
        ? quantityApproved + quantityRejected + quantityPending
        : 0,
      requestedValue: this.roundMoney(requestedTotal),
      approvedValue: this.roundMoney(approvedTotal),
    });
    this.styleTotalRow(totalRow);

    worksheet.getColumn('date').numFmt = 'dd/mm/yyyy hh:mm';
    worksheet.getColumn('approvedAt').numFmt = 'dd/mm/yyyy hh:mm';
    worksheet.getColumn('rejectedAt').numFmt = 'dd/mm/yyyy hh:mm';
    worksheet.getColumn('unitCost').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('requestedValue').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('approvedValue').numFmt = '"R$" #,##0.00';
    worksheet.autoFilter = {
      from: 'A1',
      to: `L${Math.max(1, totalRow.number - 1)}`,
    };

    // Resumo separado: valores rejeitados e pendentes nao entram nos aprovados.
    const summaryHeading = worksheet.addRow(['RESUMO POR SITUAÇÃO']);
    this.styleTotalRow(summaryHeading);
    const summaryHeader = worksheet.addRow([
      'Situação',
      'Registros',
      'Unidades',
    ]);
    summaryHeader.font = { bold: true };
    worksheet.addRow(['Aprovadas', recordsApproved, quantityApproved]);
    worksheet.addRow(['Rejeitadas', recordsRejected, quantityRejected]);
    worksheet.addRow(['Pendentes', recordsPending, quantityPending]);

    this.addCostWarning(worksheet, missingCostCount, 'L');

    const excelBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(excelBuffer);
  }

  // Descartes diretos e devolucoes descartadas aprovadas.
  // Para filtrar por loja, usa somente o snapshot historico.
  // Descartes diretos nao possuem loja ou colaborador vinculado.
  async generateDiscardsReport(
    startDate?: string,
    endDate?: string,
    storeId?: string,
    productId?: string,
  ): Promise<Buffer> {
    this.validateUuid(storeId, 'ID da loja');
    this.validateUuid(productId, 'ID do produto');

    const start = this.parseDate(startDate, 'Data inicial');
    const end = this.parseDate(endDate, 'Data final', true);

    if (start && end && start > end) {
      throw new BadRequestException(
        'A data inicial não pode ser posterior à data final.',
      );
    }

    const movements = await this.prisma.uniformStockMovement.findMany({
      where: {
        status: UniformMovementStatus.APPROVED,
        OR: [
          { type: UniformMovementType.DISCARD },
          {
            type: UniformMovementType.RETURN,
            returnCondition: UniformReturnCondition.DISCARDED,
          },
        ],
        ...(start || end
          ? {
              createdAt: {
                ...(start ? { gte: start } : {}),
                ...(end ? { lte: end } : {}),
              },
            }
          : {}),
        // Filtro historico: jamais consultar a loja atual do colaborador.
        // Descartes diretos e movimentos antigos sem snapshot nao sao
        // atribuidos retroativamente a uma loja.
        ...(storeId ? { storeIdAtMovement: storeId } : {}),
        ...(productId
          ? { variant: { is: { productId } } }
          : {}),
      },
      include: {
        employee: true,
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
      },
      orderBy: [
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Controle de Uniformes RH';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Descartes de Uniformes');
    worksheet.columns = [
      { header: 'Data', key: 'date', width: 19 },
      { header: 'Origem do descarte', key: 'origin', width: 27 },
      { header: 'Matrícula', key: 'registration', width: 18 },
      { header: 'Colaborador', key: 'employee', width: 35 },
      { header: 'Nº Loja', key: 'storeNumber', width: 18 },
      { header: 'Loja', key: 'storeName', width: 38 },
      { header: 'Código', key: 'code', width: 17 },
      { header: 'Produto', key: 'product', width: 38 },
      { header: 'Numeração', key: 'size', width: 16 },
      { header: 'Quantidade', key: 'quantity', width: 16 },
      { header: 'Custo unitário (R$)', key: 'unitCost', width: 23 },
      { header: 'Valor descartado (R$)', key: 'discardValue', width: 27 },
      { header: 'Observações', key: 'notes', width: 45 },
      { header: 'ID da movimentação', key: 'movementId', width: 40 },
    ];

    this.styleHeader(worksheet);

    let directRecords = 0;
    let returnRecords = 0;
    let directQuantity = 0;
    let returnQuantity = 0;
    let directValue = 0;
    let returnValue = 0;
    let missingCostCount = 0;

    for (const movement of movements) {
      const direct = movement.type === UniformMovementType.DISCARD;
      const unitCost =
        movement.unitCost === null ? null : Number(movement.unitCost);
      // Custo ausente nao e tratado como zero; valores sao parciais.
      const discardValue =
        unitCost === null
          ? null
          : this.roundMoney(movement.quantity * unitCost);

      if (direct) {
        directRecords++;
        directQuantity += movement.quantity;
      } else {
        returnRecords++;
        returnQuantity += movement.quantity;
      }

      if (discardValue === null) {
        missingCostCount++;
      } else if (direct) {
        directValue += discardValue;
      } else {
        returnValue += discardValue;
      }

      worksheet.addRow({
        date: this.toExcelSaoPaulo(movement.createdAt),
        origin: direct ? 'Descarte direto' : 'Devolução descartada',
        registration: direct ? '' : (movement.employee?.registration ?? ''),
        employee: direct ? '' : (movement.employee?.name ?? ''),
        storeNumber: direct
          ? 'Nao se aplica'
          : (movement.storeNumberAtMovement ?? 'Nao registrado'),
        storeName: direct
          ? 'Nao se aplica'
          : (movement.storeNameAtMovement ?? 'Loja historica nao registrada'),
        code: movement.variant.product.code,
        product: movement.variant.product.name,
        size: movement.variant.size.name,
        quantity: movement.quantity,
        unitCost,
        discardValue,
        notes: movement.notes ?? '',
        movementId: movement.id,
      });
    }

    const totalQuantity = directQuantity + returnQuantity;
    const totalValue = directValue + returnValue;
    const totalRow = worksheet.addRow({
      date: missingCostCount > 0 ? 'TOTAL PARCIAL' : 'TOTAL',
      quantity: totalQuantity,
      discardValue: this.roundMoney(totalValue),
    });
    this.styleTotalRow(totalRow);

    worksheet.getColumn('date').numFmt = 'dd/mm/yyyy hh:mm';
    worksheet.getColumn('unitCost').numFmt = '"R$" #,##0.00';
    worksheet.getColumn('discardValue').numFmt = '"R$" #,##0.00';
    worksheet.autoFilter = {
      from: 'A1',
      to: `N${Math.max(1, totalRow.number - 1)}`,
    };

    const summaryHeading = worksheet.addRow(['RESUMO POR ORIGEM']);
    this.styleTotalRow(summaryHeading);
    const summaryHeader = worksheet.addRow([
      'Origem',
      'Movimentações',
      'Unidades',
      'Valor descartado (R$)',
    ]);
    summaryHeader.font = { bold: true };
    const directRow = worksheet.addRow([
      'Descarte direto',
      directRecords,
      directQuantity,
      this.roundMoney(directValue),
    ]);
    const returnRow = worksheet.addRow([
      'Devolução descartada',
      returnRecords,
      returnQuantity,
      this.roundMoney(returnValue),
    ]);
    directRow.getCell(4).numFmt = '"R$" #,##0.00';
    returnRow.getCell(4).numFmt = '"R$" #,##0.00';

    this.addCostWarning(worksheet, missingCostCount, 'N');

    const excelBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(excelBuffer);
  }
}
