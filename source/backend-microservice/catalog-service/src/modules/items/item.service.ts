import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { CategoriesService } from '@modules/categories/categories.service';
import { PaginationDto } from '@common/dtos/pagination.dto.js';
import type { IItemRepository, ItemQueryOptions } from '@modules/items/repositories/item.repo.interface.js';
import { CreateItemDto, ToggleAvailabilityDto, UpdateItemDto } from '@modules/items/dtos.js';
import { Item } from '@modules/items/entities/item.entity.js';
import { enqueueAvailability } from '../../messaging/outbox.js';
import { ITEM_REPOSITORY_TOKEN } from '@common/constants';
import { ErrorCode } from '@common/error-codes.js';

@Injectable()
export class ItemsService {
  constructor(
    @Inject(ITEM_REPOSITORY_TOKEN)
    private readonly itemRepository: IItemRepository,

    private readonly categoriesService: CategoriesService,

    private readonly database: DataSource,
  ) {}
  async create(dto: CreateItemDto): Promise<Item> {
    await this.categoriesService.findById(dto.categoryId);

    const { name, price, categoryId, description, imagesUrl, isRemain } = dto;

    const item = new Item();
    item.name = name;
    item.price = price;
    item.categoryId = categoryId;
    item.description = description ?? null;
    item.imagesUrl = imagesUrl ?? null;
    item.isRemain = isRemain ?? true;

    return this.itemRepository.save(item);
  }

  async findAll(query: ItemQueryOptions): Promise<PaginationDto<Item>> {
    const [items, total] = await this.itemRepository.findPaginated(query);

    const pagination = new PaginationDto<Item>();
    pagination.items = items;
    pagination.page = query.page;
    pagination.limit = query.limit;
    pagination.total = total;
    pagination.totalPages = Math.ceil(total / query.limit);

    return pagination;
  }

  async findById(id: number): Promise<Item> {
    const item = await this.itemRepository.findById(id);
    if (!item) {
      throw new NotFoundException({
        message: 'Item not found',
        errorCode: ErrorCode.ITEM_NOT_FOUND,
      });
    }
    return item;
  }

  async findByIds(ids: number[]): Promise<Item[]> {
    if (ids.length === 0) return [];
    return this.itemRepository.findWithOptions({
      where: {
        id: In(ids),
      },
    });
  }

  async update(id: number, dto: UpdateItemDto): Promise<Item> {
    if (dto.categoryId !== undefined) await this.categoriesService.findById(dto.categoryId);
    return this.database.transaction(async manager => {
      // Both PATCH endpoints serialize changes on the same row. Reading inside
      // the transaction also avoids overwriting a concurrent availability edit.
      const item = await manager.findOne(Item, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!item) throw new NotFoundException({ message: 'Item not found', errorCode: ErrorCode.ITEM_NOT_FOUND });
      const previous = item.isRemain;
      const { name, price, categoryId, description, imagesUrl, isRemain } = dto;
      if (categoryId !== undefined) item.categoryId = categoryId;
      if (name !== undefined) item.name = name;
      if (price !== undefined) item.price = price;
      if (description !== undefined) item.description = description ?? null;
      if (imagesUrl !== undefined) item.imagesUrl = imagesUrl ?? null;
      if (isRemain !== undefined) item.isRemain = isRemain;
      const saved = await manager.save(Item, item);
      if (previous !== saved.isRemain) {
        const [[row]] = await manager.query('UPDATE items SET version = version + 1 WHERE id = $1 RETURNING version', [id]);
        await enqueueAvailability(manager, id, saved.isRemain, Number(row.version));
      }
      return saved;
    });
  }

  toggleAvailability(id: number, dto: ToggleAvailabilityDto): Promise<Item> {
    return this.update(id, { isRemain: dto.isRemain });
  }

  async remove(id: number): Promise<void> {
    await this.database.transaction(async manager => {
      const result = await manager.createQueryBuilder().delete().from(Item).where({ id }).returning('version').execute();
      if (!result.affected) {
        throw new NotFoundException({ message: 'Item not found', errorCode: ErrorCode.ITEM_NOT_FOUND });
      }
      await enqueueAvailability(manager, id, false, Number(result.raw[0].version) + 1);
    });
  }
}
