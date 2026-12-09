import { Test, TestingModule } from '@nestjs/testing';
import { HttpStatus } from '@nestjs/common';
import { TableController } from './table.controller';
import { TableService } from './table.service';
import { Table } from './table.entity';
import { CreateTableDto, UpdateTableDto } from './repositories/dtos';
import { ApiResponseDto } from '@common/dtos/api-response.dto';
import { TableStatus } from '@common/enums.js';

describe('TableController', () => {
  let controller: TableController;
  let serviceMock: jest.Mocked<TableService>;

  beforeEach(async () => {
    serviceMock = {
      create: jest.fn(),
      findAll: jest.fn(),
      getJoinRedirectUrl: jest.fn(),
      generateQrPng: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
      toggleStatus: jest.fn(),
    } as unknown as jest.Mocked<TableService>;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TableController],
      providers: [
        {
          provide: TableService,
          useValue: serviceMock,
        },
      ],
    }).compile();

    controller = module.get<TableController>(TableController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should create a table and return a success response', async () => {
      // Arrange
      const dto: CreateTableDto = { name: 'Bàn 01', capacity: 4 };
      const createdTable: Table = {
        id: 'uuid-1234',
        miniUuid: 'TB23U6A8QK',
        name: 'Bàn 01',
        capacity: 4,
        status: TableStatus.AVAILABLE,
      };
      serviceMock.create.mockResolvedValue(createdTable);

      // Act
      const result = await controller.create(dto);

      // Assert
      expect(serviceMock.create).toHaveBeenCalledWith(dto);
      expect(result).toEqual(ApiResponseDto.success(createdTable, 'Table created successfully'));
    });
  });

  describe('findAll', () => {
    it('should return all tables in a success response', async () => {
      // Arrange
      const tables: Table[] = [
        { id: 'uuid-1', miniUuid: 'TB23U6A8QK', name: 'Bàn 01', capacity: 2, status: TableStatus.AVAILABLE },
        { id: 'uuid-2', miniUuid: 'TB23U6A8QJ', name: 'Bàn 02', capacity: 4, status: TableStatus.AVAILABLE },
      ];
      serviceMock.findAll.mockResolvedValue(tables);

      // Act
      const result = await controller.findAll({});

      // Assert
      expect(serviceMock.findAll).toHaveBeenCalledWith(undefined);
      expect(result).toEqual(ApiResponseDto.success(tables));
    });

    it('should return tables filtered by status in a success response', async () => {
      // Arrange
      const tables: Table[] = [
        { id: 'uuid-1', name: 'Bàn 01', capacity: 2, status: TableStatus.AVAILABLE },
      ];
      serviceMock.findAll.mockResolvedValue(tables);

      // Act
      const result = await controller.findAll({ status: TableStatus.AVAILABLE });

      // Assert
      expect(serviceMock.findAll).toHaveBeenCalledWith(TableStatus.AVAILABLE);
      expect(result).toEqual(ApiResponseDto.success(tables));
    });

    describe('join', () => {
      it('should redirect to the customer app URL returned by the service', async () => {
        serviceMock.getJoinRedirectUrl.mockResolvedValue(
          'http://localhost:5173/?tableId=uuid-123',
        );

        await expect(controller.join('TB23U6A8QK')).resolves.toEqual({
          url: 'http://localhost:5173/?tableId=uuid-123',
          statusCode: HttpStatus.FOUND,
        });
        expect(serviceMock.getJoinRedirectUrl).toHaveBeenCalledWith('TB23U6A8QK');
      });
    });
  });

  describe('findOne', () => {
    it('should return a table by id in a success response', async () => {
      // Arrange
      const tableId = 'uuid-123';
      const table: Table = {
        id: tableId,
        name: 'Bàn 01',
        capacity: 4,
        status: TableStatus.AVAILABLE,
      };
      serviceMock.findById.mockResolvedValue(table);

      // Act
      const result = await controller.findOne(tableId);

      // Assert
      expect(serviceMock.findById).toHaveBeenCalledWith(tableId);
      expect(result).toEqual(ApiResponseDto.success(table));
    });
  });

  describe('update', () => {
    it('should update a table and return a success response', async () => {
      // Arrange
      const tableId = 'uuid-123';
      const dto: UpdateTableDto = { name: 'Bàn VIP 01', capacity: 6 };
      const updatedTable: Table = {
        id: tableId,
        name: 'Bàn VIP 01',
        capacity: 6,
        status: TableStatus.AVAILABLE,
      };
      serviceMock.update.mockResolvedValue(updatedTable);

      // Act
      const result = await controller.update(tableId, dto);

      // Assert
      expect(serviceMock.update).toHaveBeenCalledWith(tableId, dto);
      expect(result).toEqual(ApiResponseDto.success(updatedTable, 'Table updated successfully'));
    });
  });

  describe('remove', () => {
    it('should delete a table and return a success response', async () => {
      // Arrange
      const tableId = 'uuid-123';
      serviceMock.remove.mockResolvedValue(undefined);

      // Act
      const result = await controller.remove(tableId);

      // Assert
      expect(serviceMock.remove).toHaveBeenCalledWith(tableId);
      expect(result).toEqual(ApiResponseDto.success(null, 'Delete table successfully'));
    });
  });

  describe('toggleStatus', () => {
    it('should toggle status of a table and return a success response', async () => {
      // Arrange
      const tableId = 'uuid-123';
      const toggledTable: Table = {
        id: tableId,
        name: 'Bàn 01',
        capacity: 4,
        status: TableStatus.CLOSED,
      };
      serviceMock.toggleStatus.mockResolvedValue(toggledTable);

      // Act
      const result = await controller.toggleStatus(tableId);

      // Assert
      expect(serviceMock.toggleStatus).toHaveBeenCalledWith(tableId);
      expect(result).toEqual(ApiResponseDto.success(toggledTable, 'Table status toggled successfully'));
    });
  });
});
