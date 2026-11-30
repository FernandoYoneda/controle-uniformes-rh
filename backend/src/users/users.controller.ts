import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { UserRole } from '../../generated/prisma/enums';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto';
import { SetUserActiveDto } from './dto/set-user-active.dto';
import { UsersService } from './users.service';

type AuthenticatedRequest = Request & {
  user?: {
    id: string;
  };
};

@Controller('users')
@Roles(UserRole.ADMIN)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  private getActorId(request: AuthenticatedRequest): string {
    const actorId = request.user?.id;

    if (!actorId) {
      throw new UnauthorizedException('Usuario nao autenticado.');
    }

    return actorId;
  }

  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.usersService.findOne(id);
  }

  @Post()
  create(@Body() input: CreateUserDto) {
    return this.usersService.create(input);
  }

  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.update(
      id,
      input,
      this.getActorId(request),
    );
  }

  @Patch(':id/password')
  resetPassword(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: ResetUserPasswordDto,
  ) {
    return this.usersService.resetPassword(id, input.password);
  }

  @Patch(':id/active')
  setActive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: SetUserActiveDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.setActive(
      id,
      input.active,
      this.getActorId(request),
    );
  }
}
