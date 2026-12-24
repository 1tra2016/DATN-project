import { Controller, Post, Body, Headers, ForbiddenException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '@common/decorators/index.js';
import { secret } from '../../messaging/payment.contract.js';
import { OrdersService, type Selection } from './orders.service.js';

@ApiExcludeController()
@Public()
@Controller('internal/checkout')
export class ReservationController {
 constructor(private readonly orders:OrdersService){}
 @Post('reserve')
 reserve(@Headers('x-payment-key') key:string,@Body() selection:Selection){
 if(key!==secret()) throw new ForbiddenException();
 return this.orders.reserve(selection);
 }
 @Post('result')
 result(@Headers('x-payment-key') key:string,@Body() body:{id:string}){
 if(key!==secret()) throw new ForbiddenException();
 return this.orders.result(body.id);
 }
 @Post('abandon')
 abandon(@Headers('x-payment-key') key:string,@Body() body:{id:string}){
 if(key!==secret()) throw new ForbiddenException();
 return this.orders.abandon(body.id);
 }
}
