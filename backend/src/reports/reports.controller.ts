import {
  Controller,
  Get,
  Header,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '../../generated/prisma/enums';
import { Roles } from '../auth/decorators/roles.decorator';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
  ) {}

  @Get('stock')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  async downloadStockReport(
    @Query('productId') productId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const buffer =
      await this.reportsService.generateStockReport(productId);

    const date = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-estoque-${date}.xlsx"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.status(200).send(buffer);
  }

  @Get('deliveries')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  async downloadDeliveriesReport(
    @Query('startDate') startDate: string | undefined,
    @Query('endDate') endDate: string | undefined,
    @Query('storeId') storeId: string | undefined,
    @Query('productId') productId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const buffer =
      await this.reportsService.generateDeliveriesReport(
        startDate,
        endDate,
        storeId,
        productId,
      );

    const date = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-entregas-${date}.xlsx"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.status(200).send(buffer);
  }

  @Get('returns')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  async downloadReturnsReport(
    @Query('startDate') startDate: string | undefined,
    @Query('endDate') endDate: string | undefined,
    @Query('storeId') storeId: string | undefined,
    @Query('productId') productId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const buffer =
      await this.reportsService.generateReturnsReport(
        startDate,
        endDate,
        storeId,
        productId,
      );

    const date = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-devolucoes-${date}.xlsx"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.status(200).send(buffer);
  }

  @Get('purchases')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  async downloadPurchasesReport(
    @Query('startDate') startDate: string | undefined,
    @Query('endDate') endDate: string | undefined,
    @Query('productId') productId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const buffer =
      await this.reportsService.generatePurchasesReport(
        startDate,
        endDate,
        productId,
      );

    const date = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-compras-${date}.xlsx"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.status(200).send(buffer);
  }

  @Get('discards')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  async downloadDiscardsReport(
    @Query('startDate') startDate: string | undefined,
    @Query('endDate') endDate: string | undefined,
    @Query('storeId') storeId: string | undefined,
    @Query('productId') productId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.reportsService.generateDiscardsReport(
      startDate,
      endDate,
      storeId,
      productId,
    );

    const date = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-descartes-${date}.xlsx"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.status(200).send(buffer);
  }
}
