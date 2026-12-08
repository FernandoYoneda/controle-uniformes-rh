import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import { UserRole } from '../../generated/prisma/enums';
import { Roles } from '../auth/decorators/roles.decorator';

import { UniformStockMovementsService } from './uniform-stock-movements.service';
import { UniformReceiptsService } from './uniform-receipts.service';
import { UniformBatchesService } from './uniform-batches.service';
import { UniformPurchaseBatchesService } from './uniform-purchase-batches.service';
import { CreateUniformBatchDto } from './dto/create-uniform-batch.dto';
import { CreateUniformPurchaseBatchDto } from './dto/create-uniform-purchase-batch.dto';
import { CreateUniformStockMovementDto } from './dto/create-uniform-stock-movement.dto';
import { UpdateUniformStockMovementDto } from './dto/update-uniform-stock-movement.dto';

type AuthenticatedRequest = Request & {
  user: {
    id: string;
    role: UserRole;
  };
};

@Controller('uniform-stock-movements')
export class UniformStockMovementsController {
  constructor(
    private readonly uniformStockMovementsService: UniformStockMovementsService,
    private readonly uniformReceiptsService: UniformReceiptsService,
    private readonly uniformBatchesService: UniformBatchesService,
    private readonly uniformPurchaseBatchesService: UniformPurchaseBatchesService,
  ) {}

  @Post()
  create(
    @Body() dto: CreateUniformStockMovementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformStockMovementsService.create(dto, request.user.id);
  }

  @Get()
  findAll() {
    return this.uniformStockMovementsService.findAll();
  }

  @Post('purchase-batches')
  createPurchaseBatch(
    @Body() dto: CreateUniformPurchaseBatchDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformPurchaseBatchesService.create(dto, request.user.id);
  }

  @Get('purchase-batches')
  findPurchaseBatches() {
    return this.uniformPurchaseBatchesService.findAll();
  }

  @Get('purchase-batches/:id')
  findPurchaseBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.uniformPurchaseBatchesService.findOne(id);
  }

  @Patch('purchase-batches/:id/approve')
  @Roles(UserRole.ADMIN)
  approvePurchaseBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformPurchaseBatchesService.approve(id, request.user.id);
  }

  @Patch('purchase-batches/:id/reject')
  @Roles(UserRole.ADMIN)
  rejectPurchaseBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformPurchaseBatchesService.reject(id, request.user.id);
  }

  @Post('batches')
  createBatch(
    @Body() dto: CreateUniformBatchDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformBatchesService.create(dto, request.user.id);
  }

  @Get('batches/employee/:employeeId')
  findBatches(@Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.uniformBatchesService.list(employeeId);
  }

  @Get('batches/:id/delivery-receipt')
  async batchDeliveryReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const pdf = await this.uniformReceiptsService.generateBatchReceipt(id, 'delivery');
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="atendimento-entrega-${id}.pdf"`);
    response.setHeader('Content-Length', pdf.length);
    response.end(pdf);
  }

  @Get('batches/:id/return-receipt')
  async batchReturnReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const pdf = await this.uniformReceiptsService.generateBatchReceipt(id, 'return');
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="atendimento-devolucao-${id}.pdf"`);
    response.setHeader('Content-Length', pdf.length);
    response.end(pdf);
  }

  @Get(':id/delivery-receipt')
  async downloadDeliveryReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const pdf = await this.uniformReceiptsService.generateReceipt(
      id,
      'delivery',
    );

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="comprovante-entrega-${id}.pdf"`,
    );
    response.setHeader('Content-Length', pdf.length);

    response.end(pdf);
  }

  @Get(':id/return-receipt')
  async downloadReturnReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const pdf = await this.uniformReceiptsService.generateReceipt(id, 'return');

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="comprovante-devolucao-${id}.pdf"`,
    );
    response.setHeader('Content-Length', pdf.length);

    response.end(pdf);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.uniformStockMovementsService.findOne(id);
  }

  @Patch(':id/approve')
  @Roles(UserRole.ADMIN)
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformStockMovementsService.approve(id, request.user.id);
  }

  @Patch(':id/reject')
  @Roles(UserRole.ADMIN)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformStockMovementsService.reject(id, request.user.id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.RH)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUniformStockMovementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.uniformStockMovementsService.update(
      id,
      dto,
      request.user.id,
      request.user.role,
    );
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.uniformStockMovementsService.remove(id);
  }
}
