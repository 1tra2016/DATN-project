import { InjectionToken } from '@nestjs/common';
import type { IItemRepository } from '@modules/items/repositories/item.repo.interface';

export const ITEM_REPOSITORY_TOKEN: InjectionToken<IItemRepository> = Symbol('IItemRepository');
