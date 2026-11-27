import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '../../generated/prisma/enums';
import { Roles } from '../auth/decorators/roles.decorator';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.RH)
  getDashboard(
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('storeId') storeId?: string,
    @Query('productId') productId?: string,
  ) {
    return this.dashboardService.getStockSummary(
      startDate,
      endDate,
      storeId,
      productId,
    );
  }
}
