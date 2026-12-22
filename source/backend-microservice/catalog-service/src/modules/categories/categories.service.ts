import { Injectable, Inject, InjectionToken, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { Category } from './entities/category.entity.js';
import type { ICategoryRepository } from './repositories/category.repository.interface.js';
import  type { IItemRepository } from '@modules/items/repositories/item.repo.interface.js';
import { ITEM_REPOSITORY_TOKEN } from '@common/constants.js';
import { ErrorCode } from '@common/error-codes.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

export const CATEGORY_REPOSITORY_TOKEN: InjectionToken<ICategoryRepository> 
  = Symbol('ICategoryRepository');

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(CATEGORY_REPOSITORY_TOKEN)
    private readonly categoryRepository: ICategoryRepository,
    @Inject(ITEM_REPOSITORY_TOKEN)
    private readonly itemRepository: IItemRepository,
  ) {}

  async create(dto: CreateCategoryDto): Promise<Category> {
    await this.existsByName(dto.name);
    const category = new Category();
    Object.assign(category, dto);
    return this.categoryRepository.save(category);
  }

  async findAll(): Promise<Category[]> {
    const categories = await this.categoryRepository.findAll();
    const countMap = await this.itemRepository.countGroupedByCategory();
    for (const category of categories) {
      category.totalItem = countMap.get(category.id) ?? 0;
    }
    return categories;
  }


  async findById(id: number): Promise<Category> {
    const category = await this.categoryRepository.findById(id);
    if (!category) {
      throw new NotFoundException({
        message: 'Category not found',
        errorCode: ErrorCode.CATEGORY_NOT_FOUND,
      });
    }
    return category;
  }

  async update(id: number, dto: UpdateCategoryDto): Promise<Category | null> {
    const category = await this.findById(id);

    if(dto.name && dto.name !== category.name) {
      await this.existsByName(dto.name);
    }

    Object.assign(category, dto);
    return this.categoryRepository.save(category);
  }

  async delete(id: number): Promise<void> {
    await this.findById(id);

    const linked = await this.itemRepository.findWithOptions({
      select: { id: true },
      where: { categoryId: id },
      take: 1,
    });
    if (linked.length) throw this.categoryHasItems();

    try {
      await this.categoryRepository.delete(id);
    } catch (error) {
      // An item may have been linked after the check above.
      if (error instanceof QueryFailedError) {
        const pg = error.driverError as Error & { code?: string; constraint?: string };
        if ((pg.code === '23001' || pg.code === '23503') && pg.constraint === 'FK_0c4aa809ddf5b0c6ca45d8a8e80') {
          throw this.categoryHasItems();
        }
      }
      throw error;
    }
  }

  private categoryHasItems(): BadRequestException {
    return new BadRequestException({
      message: 'Cannot delete a category while items are linked to it',
      errorCode: ErrorCode.CATEGORY_HAS_ITEMS,
    });
  }

  async existsByName(name: string): Promise<void> {
    if(await this.categoryRepository.findByName(name)) {
      throw new ConflictException({
        message: 'Category name already exists',
        errorCode: ErrorCode.CATEGORY_NAME_ALREADY_EXISTS,
      });
    }
  }
}