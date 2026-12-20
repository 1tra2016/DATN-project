import { Controller, Body, Post, Headers, BadRequestException } from '@nestjs/common';
import { Public } from '@common/decorators/public.decorator.js';
import { ApiExcludeController } from '@nestjs/swagger';
import { authorizeInternal } from '../../internal.js';
import { ItemsService } from './item.service.js';
@ApiExcludeController()
@Controller('internal')
export class InternalItemsController {
  constructor(private readonly items: ItemsService) {}
  @Public()
  @Post('items')
  lookup(@Headers('x-internal-key') key: string, @Body() ids: number[]) {
    authorizeInternal(key);
    if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger)) throw new BadRequestException();
    return this.items.findByIds(ids);
  }
}
