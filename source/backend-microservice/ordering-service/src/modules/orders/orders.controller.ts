import {Req} from '@nestjs/common';
import {
  Controller, Get, Post, Patch, Param, Body, Query,
  HttpCode, HttpStatus, ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiResponse, ApiParam, ApiBearerAuth,
} from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '@common/decorators/index.js';
import { Role } from '@common/enums.js';
import { ApiResponseDto } from '@common/dtos/api-response.dto.js';
import { OrdersService } from './orders.service.js';
import { CreateOrderDto } from './dtos/create-order.dto.js';
import { UpdateOrderStatusDto } from './dtos/update-order-status.dto.js';
import { QueryOrdersDto } from './dtos/query-orders.dto.js';
import { CreateOrderCancellationDto } from './dtos/create-order-cancellation.dto.js';
import { DecideOrderCancellationDto } from './dtos/decide-order-cancellation.dto.js';
import type { OrderCancellationActor as User } from './orders.service.js';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // ── Public Customer Endpoints ──

  @Public()
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Place a new order (anonymous customer)' })
  @ApiResponse({
    status: 201,
    description: 'Order created successfully; data.trackingCode can be used with GET /api/orders/track/{trackingCode}',
    schema: {
      example: {
        success: true,
        message: 'Order placed successfully',
        data: {
          trackingCode: 'a1b2c3d4e5f',
          tableCode: 'TB23U6A8QK',
          status: 'NEW',
          totalAmount: '60000.00',
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Validation error or item out of stock' })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async createOrder(@Body() dto: CreateOrderDto) {
    const order = await this.ordersService.createOrder(dto);
    // The legacy create response contains line values only. Detail reads include item metadata.
    for (const line of order.orderItems ?? []) {
      Object.defineProperty(line, 'item', { enumerable: false });
    }
    const { tableId, table, ...data } = order;
    return ApiResponseDto.success({ ...data, tableCode: dto.tableCode }, 'Order placed successfully');
  }

  @Public()
  @Get('track/:trackingCode')
  @ApiOperation({ summary: 'Track order status by tracking code (anonymous customer)' })
  @ApiParam({ name: 'trackingCode', description: 'Customer-facing order tracking code' })
  @ApiResponse({ status: 200, description: 'Order details' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async trackOrder(@Param('trackingCode') trackingCode: string) {
    const { tableId, table, ...data } = await this.ordersService.trackOrder(trackingCode);
    return ApiResponseDto.success({ ...data, tableCode: table?.tableCode });
  }

  // ── Protected Admin/Staff Endpoints ──

  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @Get()
  @ApiOperation({ summary: 'Get order board (paginated list)' })
  @ApiResponse({ status: 200, description: 'Paginated order list' })
  async findAll(@Query() query: QueryOrdersDto) {
    const result = await this.ordersService.findAll(query);
    return ApiResponseDto.success(result);
  }

  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @Get('cancellation-requests/pending')
  @ApiOperation({ summary: 'List pending order cancellation requests' })
  async listPendingOrderCancellations() {
    const requests = await this.ordersService.listPendingOrderCancellations();
    return ApiResponseDto.success(requests, 'Pending cancellation requests');
  }

  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @Post(':id/cancellation-requests')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Request cancellation of an unpaid order' })
  @ApiParam({ name: 'id', description: 'Order ID (integer)' })
  @ApiResponse({ status: 409, description: 'A cancellation request is already pending' })
  async createOrderCancellationRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateOrderCancellationDto,
    @CurrentUser() user: User,
  ) {
    const request = await this.ordersService.createOrderCancellationRequest(
      id,
      dto,
      { id: user.id, fullName: user.fullName },
    );
    return ApiResponseDto.success(request, 'Cancellation request submitted');
  }

  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @Post(':id/cancellation-requests/:requestId/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve or reject an order cancellation request' })
  @ApiParam({ name: 'id', description: 'Order ID (integer)' })
  @ApiParam({ name: 'requestId', description: 'Cancellation request ID (integer)' })
  async decideOrderCancellationRequest(
    @Param('id', ParseIntPipe) id: number,
    @Param('requestId', ParseIntPipe) requestId: number,
    @Body() dto: DecideOrderCancellationDto,
    @CurrentUser() user: User,
  ) {
    const request = await this.ordersService.decideOrderCancellationRequest(
      id,
      requestId,
      dto,
      { id: user.id, fullName: user.fullName },
    );
    return ApiResponseDto.success(request, 'Cancellation request resolved');
  }

  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @Get(':id')
  @ApiOperation({ summary: 'Get order detail by ID' })
  @ApiParam({ name: 'id', description: 'Order ID (integer)' })
  @ApiResponse({ status: 200, description: 'Order detail' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const order = await this.ordersService.findOrderDetailById(id);
    return ApiResponseDto.success(order);
  }

  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @Patch(':id/status')
  @ApiOperation({ summary: 'Update order status (state machine)' })
  @ApiParam({ name: 'id', description: 'Order ID (integer)' })
  @ApiResponse({ status: 200, description: 'Status updated' })
  @ApiResponse({ status: 400, description: 'Invalid state transition' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: User,@Req() request:{headers:{authorization?:string}},
  ) {
    const order = await this.ordersService.updateStatus(id, dto, {
      id: user.id,
      fullName: user.fullName,
    },request.headers.authorization);
    return ApiResponseDto.success(order, 'Order status updated');
  }
}



@ApiTags('Customer Tables')
@Public()
@Controller('customer/tables')
export class CustomerTableOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get(':tableCode/orders')
  @ApiOperation({ summary: 'Get unpaid active orders for an occupied table' })
  @ApiParam({ name: 'tableCode', description: 'Public table code' })
  @ApiResponse({ status: 200, description: 'Active table orders with their items' })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async findActiveOrders(
    @Param('tableCode') tableCode: string,
  ): Promise<ApiResponseDto<unknown[]>> {
    const orders = await this.ordersService.findCustomerActiveOrdersByTableCode(tableCode);
    const data = orders.map((order) => ({
      trackingCode: order.trackingCode,
      createdAt: order.createdAt,
      status: order.status,
      totalAmount: order.totalAmount,
      orderItems: order.orderItems.map((orderItem) => ({
        itemId: orderItem.itemId,
        name: orderItem.item.name,
        quantity: orderItem.quantity,
        priceAtOrder: orderItem.priceAtOrder,
        note: orderItem.note,
      })),
    }));
    return ApiResponseDto.success(data);
  }
}
