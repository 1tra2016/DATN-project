import { Public, Roles } from '@common/decorators';
import { Role } from '@common/enums';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, ParseIntPipe, NotFoundException, Query, Redirect, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { TableService } from './table.service';
import { CreateTableDto, TableQueryDto, TableResponseDto, UpdateTableDto } from './repositories/dtos';
import { ApiResponseDto } from '@common/dtos/api-response.dto';

const ParseTableId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Table not found'),
});

@ApiTags('Tables')
@ApiBearerAuth('JWT-auth')
@Controller('tables')
export class TableController {
  constructor(private readonly tablesService: TableService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Create a new table with auto-generated public code' })
  @ApiResponse({ status: 201, description: 'Table created successfully', type: TableResponseDto })
  @ApiResponse({ status: 409, description: 'Table name already exists' })
  async create(@Body() dto: CreateTableDto): Promise<ApiResponseDto<TableResponseDto>> {
    const table = await this.tablesService.create(dto);
    return ApiResponseDto.success(table, 'Table created successfully');
  }

  // ApiRes<Table>
  // ApiResponseDto<TableResponseDto>

  @Get()
  @Roles(Role.STAFF, Role.OWNER)
  @ApiOperation({ summary: 'List all tables with optional status filter' })
  @ApiResponse({ status: 200, description: 'Returns all tables', type: [TableResponseDto] })
  async findAll(@Query() query: TableQueryDto): Promise<ApiResponseDto<TableResponseDto[]>> {
    const tables = await this.tablesService.findAll(query.status);
    return ApiResponseDto.success(tables);
  }

  @Get('join/:tableCode')
  @Public()
  @Redirect()
  @ApiOperation({ summary: 'Validate a public table code and redirect to the customer app' })
  @ApiParam({ name: 'tableCode', description: 'Public table code', example: 'TB23U6A8QK' })
  @ApiResponse({ status: 302, description: 'Redirects to the customer app with the public table code' })
  @ApiResponse({ status: 404, description: 'Table code is invalid or the table is closed' })
  async join(@Param('tableCode') tableCode: string): Promise<{ url: string; statusCode: number }> {
    const url = await this.tablesService.getJoinRedirectUrl(tableCode);
    return { url, statusCode: HttpStatus.FOUND };
  }

  @Get(':tableCode/qr')
  @Roles(Role.OWNER, Role.STAFF)
  @ApiOperation({ summary: 'Generate a PNG QR code for a table join URL' })
  @ApiParam({ name: 'tableCode', description: 'Public table code', example: 'TB23U6A8QK' })
  @ApiProduces('image/png')
  @ApiResponse({ status: 200, description: 'QR code image' })
  @ApiResponse({ status: 404, description: 'Table code not found' })
  async getQrCode(
    @Param('tableCode') tableCode: string,
    @Res() response: Response,
  ): Promise<void> {
    const image = await this.tablesService.generateQrPng(tableCode);
    response.setHeader('Content-Type', 'image/png');
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(image);
  }

  @Public()
  @Get('code/:tableCode')
  async byCode(@Param('tableCode') code: string) {
    const { tableCode, name, status, capacity } = await this.tablesService.findByTableCode(code);
    return ApiResponseDto.success({ tableCode, name, status, capacity });
  }

  @Get(':id')
  @Roles(Role.OWNER, Role.STAFF)
  @ApiOperation({ summary: 'Get a single table by ID' })
  @ApiParam({ name: 'id', description: 'Table ID' })
  @ApiResponse({ status: 200, description: 'Table found', type: TableResponseDto })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async findOne(@Param('id', ParseTableId) id: number): Promise<ApiResponseDto<TableResponseDto>> {
    const table = await this.tablesService.findById(id);
    return ApiResponseDto.success(table);
  }

  @Patch(':id')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Update table name and/or capacity (QR unchanged)' })
  @ApiParam({ name: 'id', description: 'Table ID' })
  @ApiResponse({ status: 200, description: 'Table updated successfully', type: TableResponseDto })
  @ApiResponse({ status: 404, description: 'Table not found' })
  @ApiResponse({ status: 409, description: 'Table name already exists' })
  async update(@Param('id', ParseTableId) id: number, @Body() dto: UpdateTableDto): Promise<ApiResponseDto<TableResponseDto>> {
    const table = await this.tablesService.update(id, dto);
    return ApiResponseDto.success(table, 'Table updated successfully');
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Delete a table (blocked if it has unpaid orders)' })
  @ApiParam({ name: 'id', description: 'Table ID' })
  @ApiResponse({ status: 200, description: 'Table deleted successfully' })
  @ApiResponse({ status: 400, description: 'Table has unpaid orders — cannot delete' })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async remove(@Param('id', ParseTableId) id: number): Promise<ApiResponseDto<null>> {
    await this.tablesService.remove(id);
    return ApiResponseDto.success(null, 'Delete table successfully');
  }

  @Patch(':id/toggle-status')
  @Roles(Role.STAFF, Role.OWNER)
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Toggle table status between AVAILABLE and CLOSED (realtime)' })
  @ApiParam({ name: 'id', description: 'Table ID' })
  @ApiResponse({ status: 200, description: 'Table status toggled successfully', type: TableResponseDto })
  @ApiResponse({ status: 400, description: 'Cannot toggle status of occupied table' })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async toggleStatus(@Param('id', ParseTableId) id: number): Promise<ApiResponseDto<TableResponseDto>> {
    const table = await this.tablesService.toggleStatus(id);
    return ApiResponseDto.success(table, 'Table status toggled successfully');
  }
}
