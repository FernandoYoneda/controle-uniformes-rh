import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  UniformAdjustmentDirection,
  UniformCondition,
  UniformDeliveryReason,
  UniformMovementType,
  UniformReturnCondition,
} from '../../../generated/prisma/client';

export class CreateUniformStockMovementDto {
  @IsUUID()
  variantId: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @IsEnum(UniformMovementType)
  type: UniformMovementType;

  @IsEnum(UniformCondition)
  condition: UniformCondition;

  @IsInt()
  @IsPositive()
  quantity: number;

  @ValidateIf(
    (dto: CreateUniformStockMovementDto) =>
      dto.type === UniformMovementType.DELIVERY ||
      dto.deliveryReason !== undefined,
  )
  @IsEnum(UniformDeliveryReason, {
    message: 'Para entregas, informe ADMISSION ou REPLACEMENT.',
  })
  deliveryReason?: UniformDeliveryReason;

  @ValidateIf(
    (dto: CreateUniformStockMovementDto) =>
      dto.type === UniformMovementType.RETURN ||
      dto.sourceDeliveryId !== undefined,
  )
  @IsUUID('all', {
    message: 'Para devolucoes, informe um sourceDeliveryId valido.',
  })
  sourceDeliveryId?: string;

  @ValidateIf(
    (dto: CreateUniformStockMovementDto) =>
      dto.type === UniformMovementType.RETURN ||
      dto.returnCondition !== undefined,
  )
  @IsEnum(UniformReturnCondition, {
    message: 'Para devolucoes, informe USED ou DISCARDED.',
  })
  returnCondition?: UniformReturnCondition;

  @ValidateIf(
    (dto: CreateUniformStockMovementDto) =>
      dto.type === UniformMovementType.ADJUSTMENT ||
      dto.adjustmentDirection !== undefined,
  )
  @IsEnum(UniformAdjustmentDirection, {
    message: 'Para ajustes, informe INCREASE ou DECREASE.',
  })
  adjustmentDirection?: UniformAdjustmentDirection;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitCost?: number;

  @ValidateIf(
    (dto: CreateUniformStockMovementDto) =>
      dto.type === UniformMovementType.ADJUSTMENT ||
      dto.type === UniformMovementType.DISCARD ||
      dto.notes !== undefined,
  )
  @IsString()
  @Matches(/\S/, {
    message: 'A justificativa deve conter texto.',
  })
  @MaxLength(1000)
  notes?: string;
}
