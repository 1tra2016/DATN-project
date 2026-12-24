import {
  Controller,
  Post,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  ParseUUIDPipe,
  NotFoundException,
  Get,
  Ip,
  Query,
  Headers,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBody, ApiParam, ApiBearerAuth, ApiExcludeEndpoint } from '@nestjs/swagger';
import { Public, Roles } from '@common/decorators/index.js';
import { Role, PaymentMethod, PaymentProvider } from '@common/enums.js';
import { ApiResponseDto } from '@common/dtos/api-response.dto.js';
import { PaymentsService } from './payments.service.js';
import { CheckoutTableDto } from './dtos/checkout-table.dto.js';
import { CheckoutOrdersDto } from './dtos/checkout-orders.dto.js';
import { CreateCustomerPaymentDto } from './dtos/create-customer-payment.dto.js';
import { CreateStaffPaymentDto } from './dtos/create-staff-payment.dto.js';
import { RefundPaymentDto } from './dtos/refund-payment.dto.js';
import { secret } from '../../messaging/payment.contract.js';

const ParseTableId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Table not found'),
});

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('checkout-table/:tableId')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk checkout: mark all active orders for a table as PAID' })
  @ApiParam({ name: 'tableId', description: 'Table ID' })
  @ApiResponse({ status: 200, description: 'All orders marked as PAID, table freed' })
  @ApiResponse({ status: 400, description: 'No active orders for this table' })
  @ApiResponse({ status: 404, description: 'Table not found' })
  async checkoutTable(@Param('tableId', ParseTableId) tableId: number, @Body() dto: CheckoutTableDto) {
    const orders = await this.paymentsService.checkoutTable(tableId, dto);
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
    const orders = await this.paymentsService.checkoutOrders(dto);
    return ApiResponseDto.success(orders, `${orders.length} order(s) marked as PAID`);
  }

  @Post('staff/checkout')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create a gateway payment for cashier-selected served orders' })
  async createStaffPayment(@Body() dto: CreateStaffPaymentDto, @Ip() ipAddr: string) {
    const payment = await this.paymentsService.createStaffPayment(dto, ipAddr);
    return ApiResponseDto.success(payment, 'Payment URL created');
  }

  @Get('staff/pending/:tableId')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @ApiOperation({ summary: 'List unconfirmed online checkouts at this table' })
  async pending(@Param('tableId', ParseTableId) tableId: number) {
    return ApiResponseDto.success(await this.paymentsService.pendingAtTable(tableId), 'Pending sessions');
  }

  @Post('staff/checkout/:paymentId/change-method')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create another attempt or cancel the checkout' })
  @ApiBody({ schema: { type: 'object', properties: { provider: { type: 'string', enum: ['VNPAY', 'STRIPE', 'CASH', 'TRANSFER'] } } } })
  async changeStaffMethod(
    @Param('paymentId', ParseUUIDPipe) id: string,
    @Ip() ip: string,
    @Body('provider') provider?: 'VNPAY' | 'STRIPE' | 'CASH' | 'TRANSFER',
  ) {
    if (provider === 'CASH' || provider === 'TRANSFER')
      return ApiResponseDto.success(await this.paymentsService.collectAtCounter(id, provider as PaymentMethod), 'Collected');
    if (provider) {
      return ApiResponseDto.success(
        await this.paymentsService.changeCheckout(id, provider as PaymentProvider, ip, 'staff'),
        'Checkout method changed',
      );
    }
    return ApiResponseDto.success(await this.paymentsService.cancelCheckout(id, ip), 'Checkout released');
  }

  @Public()
  @Post('customer/checkout/:paymentId/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Read checkout status for the originating browser' })
  @ApiBody({ schema: { type: 'object', required: ['cancelToken'], properties: { cancelToken: { type: 'string', pattern: '^[a-f0-9]{64}$' } } } })
  async sessionStatus(@Param('paymentId', ParseUUIDPipe) id: string, @Body('cancelToken') token: string) {
    return ApiResponseDto.success(await this.paymentsService.sessionStatus(id, token), 'Checkout status');
  }

  @Post('customer/checkout/:paymentId/change-method')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create another attempt or cancel the checkout' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['cancelToken'],
      properties: {
        cancelToken: { type: 'string', pattern: '^[a-f0-9]{64}$', description: 'Token from the original customer checkout' },
        provider: { type: 'string', enum: ['VNPAY', 'STRIPE'], description: 'Optional destination online method' },
      },
    },
  })
  async changeCustomerMethod(
    @Param('paymentId', ParseUUIDPipe) id: string,
    @Body('cancelToken') token: string,
    @Ip() ip: string,
    @Body('provider') provider?: 'VNPAY' | 'STRIPE',
  ) {
    if (provider) {
      return ApiResponseDto.success(
        await this.paymentsService.changeCustomerCheckout(id, token, provider as PaymentProvider, ip),
        'Checkout method changed',
      );
    }
    return ApiResponseDto.success(await this.paymentsService.cancelCustomerCheckout(id, token, ip), 'Checkout released');
  }

  @Post('staff/checkout/:paymentId/cancel')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.STAFF, Role.OWNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Expire a canceled cashier Stripe Checkout session' })
  async cancelStaffStripePayment(@Param('paymentId', ParseUUIDPipe) paymentId: string) {
    return ApiResponseDto.success(await this.paymentsService.cancelStaffStripePayment(paymentId), 'Stripe payment cancellation processed');
  }

  @Get('bank-list')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get list of available banks for payment' })
  @ApiResponse({ status: 200, description: 'List of available banks returned successfully' })
  async getBankList() {
    return await this.paymentsService.getBankList();
  }

  @Get('customer/methods')
  @Public()
  @ApiOperation({ summary: 'List online payment methods available to customers' })
  @ApiResponse({ status: 200, description: 'Available customer payment methods' })
  listCustomerPaymentMethods() {
    return ApiResponseDto.success(this.paymentsService.listCustomerPaymentMethods());
  }

  @Post('customer/checkout')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create an online payment for selected served customer orders' })
  @ApiResponse({ status: 200, description: 'Returns the selected provider payment URL' })
  @ApiResponse({ status: 400, description: 'Selected orders are not payable' })
  @ApiResponse({ status: 404, description: 'Table or selected orders not found' })
  async createCustomerPayment(@Body() dto: CreateCustomerPaymentDto, @Ip() ipAddr: string) {
    const payment = await this.paymentsService.createCustomerPayment(dto, ipAddr);
    return ApiResponseDto.success(payment, 'Payment URL created');
  }

  @Get('customer/stripe-return')
  @Public()
  @ApiOperation({ summary: 'Verify a customer Stripe Checkout return' })
  @ApiResponse({ status: 200, description: 'Returns the Stripe payment result' })
  async handleCustomerStripeReturn(@Query('session_id') sessionId: string) {
    return ApiResponseDto.success(await this.paymentsService.handleCustomerStripeReturn(sessionId), 'Stripe payment return verified');
  }

  @Post('stripe/webhook')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive signed Stripe Checkout webhook events' })
  @ApiResponse({ status: 200, description: 'Stripe event accepted' })
  async handleStripeWebhook(@Req() request: RawBodyRequest<Request>, @Headers('stripe-signature') signature?: string) {
    await this.paymentsService.handleStripeWebhook(request.rawBody, signature);
    return { received: true };
  }

  @Get('customer/vnpay-return')
  @Public()
  @ApiOperation({ summary: 'Verify a customer VNPay return and update selected orders' })
  @ApiResponse({ status: 200, description: 'Returns customer payment result' })
  async handleCustomerVnpayReturn(@Query() query: any) {
    return ApiResponseDto.success(await this.paymentsService.handleVnpayReturn(query), 'Payment return verified');
  }

  @Get('vnpay-ipn')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive and verify VNPay IPN notifications' })
  @ApiResponse({ status: 200, description: 'VNPay IPN acknowledgement' })
  async handleVnpayIpn(@Query() query: any) {
    return this.paymentsService.handleVnpayIpn(query);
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
    const paymentUrl = await this.paymentsService.createPaymentQr(orderId, ipAddr);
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
    const result = await this.paymentsService.handleVnpayReturn(query);
    if (!result.isSuccess) {
      return ApiResponseDto.error(result.message || 'Payment failed');
    }
    return ApiResponseDto.success(result.data, 'Payment processed');
  }
}

@ApiTags('Internal Payment Refunds')
@Controller('internal/refunds')
export class RefundController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('reviews')
  @Public()
  @ApiExcludeEndpoint()
  async reviews(@Headers('x-payment-key') key: string) {
    if (!key || key !== secret()) throw new NotFoundException();
    return ApiResponseDto.success(await this.paymentsService.listReviews(), 'Open payment reviews');
  }

  @Post(':attemptId')
  @Public()
  @ApiExcludeEndpoint()
  @HttpCode(HttpStatus.OK)
  async recordRefund(@Headers('x-payment-key') key: string, @Param('attemptId', ParseUUIDPipe) attemptId: string, @Body() dto: RefundPaymentDto) {
    if (!key || key !== secret()) {
      throw new NotFoundException('Refund endpoint not found');
    }
    return ApiResponseDto.success(await this.paymentsService.recordRefund(attemptId, dto), 'Refund record processed');
  }
}
