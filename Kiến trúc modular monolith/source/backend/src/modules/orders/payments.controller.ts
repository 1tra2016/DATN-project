import { Controller, Post, Param, Body, HttpCode, HttpStatus, ParseUUIDPipe, NotFoundException, Get, Ip, Query, Headers, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiBearerAuth } from '@nestjs/swagger';
import { Public, Roles } from '@common/decorators/index.js';
import { Role } from '@common/enums.js';
import { ApiResponseDto } from '@common/dtos/api-response.dto.js';
import { OrdersService } from './orders.service.js';
import { CheckoutTableDto } from './dtos/checkout-table.dto.js';
import { CheckoutOrdersDto } from './dtos/checkout-orders.dto.js';
import { CreateCustomerPaymentDto } from './dtos/create-customer-payment.dto.js';
import { CreateStaffPaymentDto } from './dtos/create-staff-payment.dto.js';

const ParseTableUUID = new ParseUUIDPipe({
  exceptionFactory: () => new NotFoundException('Table not found'),
});

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('checkout-table/:tableId')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk checkout: mark all active orders for a table as PAID' })
  @ApiParam({ name: 'tableId', description: 'Table UUID' })
  @ApiResponse({ status: 200, description: 'All orders marked as PAID, table freed' })
  @ApiResponse({ status: 400, description: 'No active orders for this table' })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async checkoutTable(@Param('tableId', ParseTableUUID) tableId: string, @Body() dto: CheckoutTableDto) {
    const orders = await this.ordersService.checkoutTable(tableId, dto);
    return ApiResponseDto.success(orders, `${orders.length} order(s) marked as PAID`);
  }

  @Post('checkout-orders')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Specific orders checkout: mark a list of specific active orders for a table as PAID' })
  @ApiResponse({ status: 200, description: 'Selected orders marked as PAID, table freed if all active orders terminal' })
  @ApiResponse({ status: 400, description: 'Invalid data (e.g. orders already PAID/CANCEL, or orders belong to a different table)' })
  @ApiResponse({ status: 404, description: 'Table or one of the orders not found' })
  async checkoutOrders(@Body() dto: CheckoutOrdersDto) {
    const orders = await this.ordersService.checkoutOrders(dto);
    return ApiResponseDto.success(orders, `${orders.length} order(s) marked as PAID`);
  }

  @Post('staff/checkout')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create a gateway payment for cashier-selected served orders' })
  async createStaffPayment(
    @Body() dto: CreateStaffPaymentDto,
    @Ip() ipAddr: string,
  ) {
    const payment = await this.ordersService.createStaffPayment(dto, ipAddr);
    return ApiResponseDto.success(payment, 'Payment URL created');
  }

  @Post('staff/checkout/:paymentId/cancel')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Expire a canceled cashier Stripe Checkout session' })
  async cancelStaffStripePayment(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    return ApiResponseDto.success(
      await this.ordersService.cancelStaffStripePayment(paymentId),
      'Stripe payment cancellation processed',
    );
  }

  @Get('bank-list')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get list of available banks for payment' })
  @ApiResponse({ status: 200, description: 'List of available banks returned successfully' })
  async getBankList() {
    return await this.ordersService.getBankList();
  }

  @Get('customer/methods')
  @Public()
  @ApiOperation({ summary: 'List online payment methods available to customers' })
  @ApiResponse({ status: 200, description: 'Available customer payment methods' })
  listCustomerPaymentMethods() {
    return ApiResponseDto.success(this.ordersService.listCustomerPaymentMethods());
  }

  @Post('customer/checkout')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create an online payment for selected served customer orders' })
  @ApiResponse({ status: 200, description: 'Returns the selected provider payment URL' })
  @ApiResponse({ status: 400, description: 'Selected orders are not payable' })
  @ApiResponse({ status: 404, description: 'Table or selected orders not found' })
  async createCustomerPayment(
    @Body() dto: CreateCustomerPaymentDto,
    @Ip() ipAddr: string,
  ) {
    const payment = await this.ordersService.createCustomerPayment(dto, ipAddr);
    return ApiResponseDto.success(payment, 'Payment URL created');
  }

  @Get('customer/stripe-return')
  @Public()
  @ApiOperation({ summary: 'Verify a customer Stripe Checkout return' })
  @ApiResponse({ status: 200, description: 'Returns the Stripe payment result' })
  async handleCustomerStripeReturn(
    @Query('session_id') sessionId: string,
  ) {
    return ApiResponseDto.success(
      await this.ordersService.handleCustomerStripeReturn(sessionId),
      'Stripe payment return verified',
    );
  }

  @Post('stripe/webhook')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive signed Stripe Checkout webhook events' })
  @ApiResponse({ status: 200, description: 'Stripe event accepted' })
  async handleStripeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    await this.ordersService.handleStripeWebhook(
      request.rawBody,
      signature,
    );
    return { received: true };
  }

  @Get('customer/vnpay-return')
  @Public()
  @ApiOperation({ summary: 'Verify a customer VNPay return and update selected orders' })
  @ApiResponse({ status: 200, description: 'Returns customer payment result' })
  async handleCustomerVnpayReturn(@Query() query: any) {
    return ApiResponseDto.success(
      await this.ordersService.handleVnpayReturn(query),
      'Payment return verified',
    );
  }

  @Get('vnpay-ipn')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive and verify VNPay IPN notifications' })
  @ApiResponse({ status: 200, description: 'VNPay IPN acknowledgement' })
  async handleVnpayIpn(@Query() query: any) {
    return this.ordersService.handleVnpayIpn(query);
  }

  @Post(':id/pay')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Specific orders checkout: mark a list of specific active orders for a table as PAID' })
  @ApiResponse({ status: 200, description: 'Get payment-qr successfully' })
  @ApiResponse({ status: 400, description: 'Order status not suitable for payment' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async createPaymentQr(@Param('id') orderId: number, @Ip() ipAddr: string) {
    const paymentUrl = await this.ordersService.createPaymentQr(orderId, ipAddr);
    return ApiResponseDto.success(paymentUrl, 'Get payment-url successfully');
  }

  @Get('vnpay-return')
  @Public()
  @ApiOperation({
    summary: 'VNPay return URL (frontend redirect)',
    description:
      'Called by VNPay via browser redirect after user completes payment. Used only for displaying payment result, not for updating order.',
  })
  @ApiResponse({ status: 200, description: 'Payment result returned successfully' })
  async handleVnpayReturn(@Query() query: any) {
    const result = await this.ordersService.handleVnpayReturn(query);
    if (!result.isSuccess) {
      return ApiResponseDto.error(result.message || 'Payment failed');
    }
    return ApiResponseDto.success(result.data, 'Payment processed');
  }
}
