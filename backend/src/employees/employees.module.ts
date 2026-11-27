import { Module } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { EmployeesController } from './employees.controller';
import { EmployeesImportService } from './employees-import.service';

@Module({
  controllers: [EmployeesController],
  providers: [
    EmployeesService,
    EmployeesImportService,
  ],
})
export class EmployeesModule {}
