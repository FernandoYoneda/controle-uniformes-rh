import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsDateString } from 'class-validator';
import type { Express, Request } from 'express';

import { UserRole } from '../../generated/prisma/enums';
import { Roles } from '../auth/decorators/roles.decorator';

import { EmployeesService } from './employees.service';
import { EmployeesImportService } from './employees-import.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';

type AuthenticatedRequest = Request & {
  user: {
    id: string;
    role: UserRole;
  };
};

class DismissEmployeeDto {
  @IsDateString()
  dismissalDate: string;
}

@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employeesService: EmployeesService,
    private readonly employeesImportService: EmployeesImportService,
  ) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.RH)
  create(@Body() dto: CreateEmployeeDto) {
    return this.employeesService.create(dto);
  }

  @Post('import/preview')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
  )
  previewImport(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Envie uma planilha Excel.');
    }

    if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException(
        'Somente arquivos .xlsx sao permitidos.',
      );
    }

    return this.employeesImportService.preview(file.buffer);
  }

  @Post('import/confirm')
  @Roles(UserRole.ADMIN, UserRole.RH)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
  )
  confirmImport(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Envie uma planilha Excel.');
    }

    if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException(
        'Somente arquivos .xlsx sao permitidos.',
      );
    }

    return this.employeesImportService.confirm(file.buffer);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.RH)
  findAll() {
    return this.employeesService.findAll();
  }

  @Get('uniform-pendencies')
  @Roles(UserRole.ADMIN, UserRole.RH)
  findUniformPendencies(
    @Query('storeId') storeId?: string,
    @Query('active') active?: string,
  ) {
    if (
      active !== undefined &&
      active !== 'true' &&
      active !== 'false'
    ) {
      throw new BadRequestException(
        'O filtro active deve ser true ou false.',
      );
    }

    return this.employeesService.findUniformPendencies({
      storeId,
      active:
        active === undefined
          ? undefined
          : active === 'true',
    });
  }

  @Get('registration/:registration/uniforms')
  @Roles(UserRole.ADMIN, UserRole.RH)
  findUniformsByRegistration(@Param('registration') registration: string) {
    return this.employeesService.findUniformsByRegistration(registration);
  }

  @Get(':id/transfers')
  @Roles(UserRole.ADMIN, UserRole.RH)
  findTransfers(@Param('id', ParseUUIDPipe) id: string) {
    return this.employeesService.findTransfers(id);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.RH)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.employeesService.findOne(id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.RH)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.employeesService.update(id, dto, request.user.id);
  }

  @Patch(':id/activate')
  @Roles(UserRole.ADMIN, UserRole.RH)
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.employeesService.activate(id);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.RH)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DismissEmployeeDto,
  ) {
    return this.employeesService.remove(id, dto.dismissalDate);
  }
}
