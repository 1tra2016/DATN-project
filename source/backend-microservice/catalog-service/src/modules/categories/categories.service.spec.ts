import { QueryFailedError } from 'typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesService, CATEGORY_REPOSITORY_TOKEN } from './categories.service.js';
import { ITEM_REPOSITORY_TOKEN } from '@common/constants.js';
import { Category } from './entities/category.entity.js';
import { ConflictException, NotFoundException } from '@nestjs/common';
import type { ICategoryRepository } from './repositories/category.repository.interface.js';
import type { IItemRepository } from '@modules/items/repositories/item.repo.interface.js';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let categoryRepoMock: jest.Mocked<ICategoryRepository>;
  let itemRepoMock: jest.Mocked<IItemRepository>;

  beforeEach(async () => {
    categoryRepoMock = {
      findByName: jest.fn(),
      save: jest.fn(),
      findAll: jest.fn(),
      findById: jest.fn(),
      delete: jest.fn(),
      findWithOptions: jest.fn(),
      saveMany: jest.fn(),
      exists: jest.fn(),
    };

    itemRepoMock = {
      findByName: jest.fn(),
      findPaginated: jest.fn(),
      countGroupedByCategory: jest.fn(),
      findWithOptions: jest.fn(),
      findById: jest.fn(),
      findAll: jest.fn(),
      save: jest.fn(),
      saveMany: jest.fn(),
      delete: jest.fn(),
      exists: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: CATEGORY_REPOSITORY_TOKEN,
          useValue: categoryRepoMock,
        },
        {
          provide: ITEM_REPOSITORY_TOKEN,
          useValue: itemRepoMock,
        },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  describe('findAll', () => {
    it('should return all categories with populated totalItem', async () => {
      // Arrange
      const mockCategories: Category[] = [
        Object.assign(new Category(), { id: 1, name: 'Coffee', description: 'Fresh Brew' }),
        Object.assign(new Category(), { id: 2, name: 'Tea', description: 'Hot Tea' }),
      ];
      categoryRepoMock.findAll.mockResolvedValue(mockCategories);

      const mockCounts = new Map<number, number>();
      mockCounts.set(1, 5); // 5 items in Coffee
      // Tea has no items, should default to 0
      itemRepoMock.countGroupedByCategory.mockResolvedValue(mockCounts);

      // Act
      const result = await service.findAll();

      // Assert
      expect(categoryRepoMock.findAll).toHaveBeenCalled();
      expect(itemRepoMock.countGroupedByCategory).toHaveBeenCalled();
      expect(result).toHaveLength(2);
      expect(result[0].totalItem).toBe(5);
      expect(result[1].totalItem).toBe(0);
    });
  });

  describe('create', () => {
    it('should create a category successfully', async () => {
      // Arrange
      const dto = { name: 'Desserts', description: 'Sweet treats' };
      const expectedCategory = Object.assign(new Category(), dto);
      categoryRepoMock.findByName.mockResolvedValue(null);
      categoryRepoMock.save.mockResolvedValue(expectedCategory);

      // Act
      const result = await service.create(dto);

      // Assert
      expect(categoryRepoMock.findByName).toHaveBeenCalledWith(dto.name);
      expect(categoryRepoMock.save).toHaveBeenCalledWith(expect.objectContaining({ name: dto.name }));
      expect(result).toEqual(expectedCategory);
    });

    it('should throw ConflictException if category name already exists', async () => {
      // Arrange
      const dto = { name: 'Desserts' };
      categoryRepoMock.findByName.mockResolvedValue(new Category());

      // Act & Assert
      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('findById', () => {
    it('should return category when found', async () => {
      // Arrange
      const expectedCategory = Object.assign(new Category(), { id: 1, name: 'Coffee' });
      categoryRepoMock.findById.mockResolvedValue(expectedCategory);

      // Act
      const result = await service.findById(1);

      // Assert
      expect(categoryRepoMock.findById).toHaveBeenCalledWith(1);
      expect(result).toEqual(expectedCategory);
    });

    it('should throw NotFoundException when category not found', async () => {
      // Arrange
      categoryRepoMock.findById.mockResolvedValue(null);

      // Act & Assert
      await expect(service.findById(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('should update category details successfully', async () => {
      // Arrange
      const existing = Object.assign(new Category(), { id: 1, name: 'Coffee' });
      const updateDto = { name: 'Special Coffee' };
      const updated = Object.assign(new Category(), { id: 1, name: 'Special Coffee' });

      categoryRepoMock.findById.mockResolvedValue(existing);
      categoryRepoMock.findByName.mockResolvedValue(null);
      categoryRepoMock.save.mockResolvedValue(updated);

      // Act
      const result = await service.update(1, updateDto);

      // Assert
      expect(categoryRepoMock.findById).toHaveBeenCalledWith(1);
      expect(categoryRepoMock.findByName).toHaveBeenCalledWith(updateDto.name);
      expect(result).toEqual(updated);
    });

    it('should throw ConflictException when updating to an existing name', async () => {
      // Arrange
      const existing = Object.assign(new Category(), { id: 1, name: 'Coffee' });
      const updateDto = { name: 'Tea' };

      categoryRepoMock.findById.mockResolvedValue(existing);
      categoryRepoMock.findByName.mockResolvedValue(Object.assign(new Category(), { id: 2, name: 'Tea' }));

      // Act & Assert
      await expect(service.update(1, updateDto)).rejects.toThrow(ConflictException);
    });
  });

  describe('delete', () => {
    beforeEach(() => {
      categoryRepoMock.findById.mockResolvedValue(Object.assign(new Category(), { id: 1 }));
      itemRepoMock.findWithOptions.mockResolvedValue([]);
    });

    it('deletes a category with no linked items', async () => {
      await service.delete(1);
      expect(itemRepoMock.findWithOptions).toHaveBeenCalledWith({
        select: { id: true }, where: { categoryId: 1 }, take: 1,
      });
      expect(categoryRepoMock.delete).toHaveBeenCalledWith(1);
    });

    it.each([true, false])('rejects a linked item with isRemain=%s without detaching it', async isRemain => {
      const item = { id: 10, categoryId: 1, isRemain };
      itemRepoMock.findWithOptions.mockResolvedValue([item as any]);
      await expect(service.delete(1)).rejects.toMatchObject({
        status: 400, response: { errorCode: 'CATEGORY_HAS_ITEMS' },
      });
      expect(item.categoryId).toBe(1);
      expect(itemRepoMock.saveMany).not.toHaveBeenCalled();
      expect(categoryRepoMock.delete).not.toHaveBeenCalled();
    });

    it.each(['23001', '23503'])('maps a concurrent category reference violation (%s)', async code => {
      const driverError = Object.assign(new Error(), {
        code, constraint: 'FK_0c4aa809ddf5b0c6ca45d8a8e80',
      });
      categoryRepoMock.delete.mockRejectedValue(new QueryFailedError('DELETE', [], driverError));
      await expect(service.delete(1)).rejects.toMatchObject({
        status: 400, response: { errorCode: 'CATEGORY_HAS_ITEMS' },
      });
    });

    it('propagates unrelated database errors', async () => {
      const error = new QueryFailedError('DELETE', [], new Error('connection lost'));
      categoryRepoMock.delete.mockRejectedValue(error);
      await expect(service.delete(1)).rejects.toBe(error);
    });

    it('returns not found for a missing category', async () => {
      categoryRepoMock.findById.mockResolvedValue(null);
      await expect(service.delete(1)).rejects.toThrow(NotFoundException);
      expect(categoryRepoMock.delete).not.toHaveBeenCalled();
    });
  });
});
