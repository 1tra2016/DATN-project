import { Controller, Body, Post, Headers, BadRequestException } from '@nestjs/common';
import { Public } from '@common/decorators/public.decorator.js';
import { ApiExcludeController } from '@nestjs/swagger';
import { authorizeInternal } from '../../internal.js';
import { RealtimeService } from './realtime.service.js';
@ApiExcludeController()
@Controller('internal')
export class AvailabilityController {
  constructor(private readonly realtime: RealtimeService) {}
  @Public()
  @Post('availability')
  notify(@Headers('x-internal-key') key: string, @Body() data: { itemId: number; isRemain: boolean }) {
    authorizeInternal(key);
    if (!Number.isSafeInteger(data?.itemId) || typeof data.isRemain !== 'boolean') throw new BadRequestException();
    this.realtime.emit('menu:item-availability-changed', { itemId: data.itemId, isRemain: data.isRemain });
  }
}
