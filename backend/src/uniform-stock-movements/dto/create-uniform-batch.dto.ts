import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional,
  IsPositive, IsString, IsUUID, MaxLength, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UniformBatchItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @IsPositive()
  quantity: number;

  @IsOptional()
  @IsIn(['NEW', 'USED'])
  condition?: 'NEW' | 'USED';

  @IsOptional()
  @IsIn(['USED', 'DISCARDED'])
  returnCondition?: 'USED' | 'DISCARDED';

  @IsOptional()
  @IsUUID()
  sourceDeliveryId?: string;
}

export class CreateUniformBatchDto {
  @IsUUID()
  employeeId: string;

  @IsIn(['DELIVERY', 'RETURN'])
  type: 'DELIVERY' | 'RETURN';

  @IsOptional()
  @IsIn(['ADMISSION', 'REPLACEMENT'])
  deliveryReason?: 'ADMISSION' | 'REPLACEMENT';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => UniformBatchItemDto)
  items: UniformBatchItemDto[];
}
