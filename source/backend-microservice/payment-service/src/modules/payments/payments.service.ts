import { carrier, messageSpan } from '../../messaging/trace.js';
import { ForbiddenException, Injectable, BadRequestException, NotFoundException, Logger, ConflictException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource,EntityManager } from 'typeorm';
import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {PaymentProvider,PaymentMethod,PaymentStatus} from '@common/enums.js';
import {isUUID} from 'class-validator';
import {secret,success,failure,review,type PaymentEvent} from '../../messaging/payment.contract.js';
import { CheckoutTableDto } from './dtos/checkout-table.dto.js';
import { CheckoutOrdersDto } from './dtos/checkout-orders.dto.js';
import { VnpayService } from 'nestjs-vnpay';
import { ConfigService } from '@nestjs/config';
import { VnpayIpnResponse, VnpayReturn } from './dtos/vnpay-ipn-response.js';
import { CreateCustomerPaymentDto } from './dtos/create-customer-payment.dto.js';
import { StripePaymentService } from './stripe-payment.service.js';
import type Stripe from 'stripe';
import type { CreateStaffPaymentDto } from './dtos/create-staff-payment.dto.js';
import { dateFormat, getDateInGMT7 } from 'vnpay';

type Quote={tableCode:string;tableId:number;orderIds:number[];amount:number};
type Payment=Omit<Quote,'tableCode'> & {receipt_context?:Record<string,string>;confirmed_at:Date|null;id:string;provider:string;status:PaymentStatus;gateway_transaction_no:string|null;single_order:boolean;expires_at:string|Date};
type Query=Record<string,string>;

@Injectable()
export class PaymentsService{
 private readonly logger=new Logger(PaymentsService.name);
 private timer?:NodeJS.Timeout;
 private busy=false;
 constructor(private readonly db:DataSource,private readonly vnpayService:VnpayService,private readonly stripePaymentService:StripePaymentService,private readonly configService:ConfigService){}
 onApplicationBootstrap(){
 this.timer=setInterval(()=>void this.reconcile(),30000);
 }
 onModuleDestroy(){clearInterval(this.timer)}
 private async ordering(path:string,body:unknown){
 const res=await fetch(process.env.ORDERING_URL+'/api/internal/checkout/'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(3000),headers:{'content-type':'application/json','x-payment-key':secret()},body:JSON.stringify(body)}).catch(()=>{throw new ServiceUnavailableException('Ordering unavailable')});
 const data=await res.json();
 if(!res.ok)throw new HttpException(data,res.status);
 return data;
 }
 // Persist the attempt before requesting a reservation. A crashed creator
 // cannot commit after the recovery worker has claimed its attempt.
 private async begin(selection:object,method:string,single=false){
 const id=randomUUID();
 await this.db.query('INSERT INTO payment_attempts(id) VALUES($1)',[id]);
 let reserved=false;
 try{
 const q:Quote=await this.ordering('reserve',{...selection,id,method,single});
 reserved=true;
 return await this.db.transaction(async m=>{
 const rows=await m.query("SELECT id FROM payment_attempts WHERE id=$1 AND started_at>now()-interval '1 minute' FOR UPDATE",[id]);
 if(!rows.length)throw new ConflictException('Checkout attempt expired');
 await this.lockOrders(m,q.orderIds);
 if(await this.blocked(m,q.orderIds))throw new ConflictException('Payment already received or under review');
 const [row]=await m.query(`INSERT INTO payment_transactions(id,provider,table_id,amount,expires_at,single_order) VALUES ($1,$2,$3,$4,now()+interval '30 minutes',$5) RETURNING expires_at`,[id,method,q.tableId,q.amount,single]);
 await m.query('INSERT INTO payment_transaction_orders SELECT $1,unnest($2::int[])',[id,q.orderIds]);
 await m.query('DELETE FROM payment_attempts WHERE id=$1',[id]);
 if(method==='CASH'||method==='TRANSFER')await this.finish(m,{...q,id,provider:method},true);
 return {...q,id,expiresAt:row.expires_at};
 });
 }catch(err){
 if(reserved){
 await this.ordering('abandon',{id}).catch(()=>undefined);
 }
 if(err instanceof HttpException&&err.getStatus()<500)await this.db.query('DELETE FROM payment_attempts WHERE id=$1',[id]);
 throw err;
 }
 }
 private async finish(m:EntityManager,p:Omit<Quote,'tableCode'>&{id:string;provider:string},ok:boolean,reason?:string,ref?:string,failedStatus=PaymentStatus.FAILED){
 const now=new Date();
 await m.query(`UPDATE payment_transactions SET status=$2,paid_at=$3,failure_reason=$4,gateway_transaction_no=coalesce($5,gateway_transaction_no),updated_at=now() WHERE id=$1`,[p.id,ok?'SUCCESS':failedStatus,ok?now:null,reason??null,ref??null]);
 await this.emitPayment(m,p,ok?success:failure,now);
 }
 private async emitPayment(m:EntityManager,p:Omit<Quote,'tableCode'>&{id:string;provider:string},eventType:PaymentEvent['eventType'],now=new Date()){
 const event:PaymentEvent={eventId:randomUUID(),version:1,eventType,occurredAt:now.toISOString(),data:{paymentId:p.id,method:p.provider,amount:Number(p.amount),currency:'VND',tableId:p.tableId,orderIds:p.orderIds}};
 await m.query('INSERT INTO payment_outbox_events(id,event_type,aggregate_id,payload,trace_context) VALUES($1,$2,$3,$4,$5)',[event.eventId,event.eventType,p.id,event,carrier()]);
 }
 private async manual(input:object,method:PaymentMethod){
 if(![PaymentMethod.CASH,PaymentMethod.TRANSFER].includes(method))throw new BadRequestException('Use online checkout to verify gateway payments');
 const {id}=await this.begin(input,method);
 // Preserve the synchronous Order[] response without writing Ordering data.
 const deadline=Date.now()+4000;
 do{
 await wait(100);
 const result=await this.ordering('result',{id});
 if(result.succeeded)return result.orders;
 }while(Date.now()<deadline);
 throw new ServiceUnavailableException('Payment recorded. Refresh order status before retrying. '+id);
 }
 checkoutOrders(dto:CheckoutOrdersDto){return this.manual({tableId:dto.tableId,orderIds:dto.orderIds},dto.paymentMethod)}
 checkoutTable(tableId:number,dto:CheckoutTableDto){return this.manual({tableId},dto.paymentMethod)}
  listCustomerPaymentMethods() {
    const methods = [
      {
        id: PaymentProvider.VNPAY,
        name: 'VNPay',
        description: 'Thanh toán trực tuyến qua VNPay',
      },
    ];

    if (this.stripePaymentService.isConfigured()) {
      methods.push({
        id: PaymentProvider.STRIPE,
        name: 'Stripe',
        description: 'Thanh toán trực tuyến bằng thẻ qua Stripe',
      });
    }

    return methods;
  }


 createCustomerPayment(dto:CreateCustomerPaymentDto,ip:string){
 return this.online({tableCode:dto.tableCode,trackingCodes:dto.trackingCodes.map(c=>c.trim())},dto.provider,ip,'customer');
 }
 createStaffPayment(dto:CreateStaffPaymentDto,ip:string){
 return this.online({tableId:dto.tableId,orderIds:dto.orderIds},dto.provider,ip,'staff');
 }
 async createPaymentQr(orderId:number,ip:string){
 return (await this.online({orderIds:[Number(orderId)]},PaymentProvider.VNPAY,ip,'staff',true)).paymentUrl;
 }
 private async online(selection:object,provider:PaymentProvider,ip:string,target:'staff'|'customer',single=false){
 if(provider===PaymentProvider.STRIPE)this.stripePaymentService.assertConfigured();
 const {id,tableId,tableCode,orderIds,amount,expiresAt}=await this.begin(selection,provider,single);
 let paymentUrl:string;
 if(provider===PaymentProvider.VNPAY){
 try{
 const callback=new URL(this.configService.getOrThrow<string>(target==='customer'?'customerAppUrl':'vnpay.returnUrl'));
 if(target==='customer'){callback.searchParams.set('tableCode',tableCode);callback.searchParams.set('paymentReturn','vnpay')}
 paymentUrl=this.vnpayService.buildPaymentUrl({vnp_CreateDate:this.vnpCreated(expiresAt),vnp_Amount:amount,vnp_OrderInfo:'Thanh toan '+orderIds.length+' don hang',vnp_TxnRef:single?orderIds[0]+'-'+id:id,vnp_IpAddr:ip,vnp_ReturnUrl:callback.toString(),vnp_ExpireDate:dateFormat(getDateInGMT7(expiresAt))});
 }catch(e){await this.abort(id,'Invalid VNPay configuration');throw e}
 }else{
 const session=await this.stripePaymentService.createCheckoutSession(id,String(tableId),tableCode,orderIds.length,amount,target);
 await this.db.query('UPDATE payment_transactions SET gateway_transaction_no=$2,expires_at=$3 WHERE id=$1',[id,session.id,new Date(session.expires_at*1000)]);
 if(!session.url)throw new ServiceUnavailableException('Stripe session unavailable');
 paymentUrl=session.url;
 }
 return {provider,reference:id,amount,orderCount:orderIds.length,paymentUrl,...(target==='customer'?{cancelToken:this.cancelToken(id)}:{})};
 }
  async getBankList() {
    return await this.vnpayService.getBankList();
  }

  async handleCustomerStripeReturn(sessionId: string) {
    if (!sessionId?.trim()) {
      throw new BadRequestException('Stripe Checkout session ID is required');
    }

    const session =
      await this.stripePaymentService.retrieveCheckoutSession(sessionId);
    return this.completeStripePayment(session);
  }

 // A public table code alone must never authorize cancelling another browser's payment.
 private cancelToken(id:string) {
   return createHmac('sha256',secret()).update('customer-cancel:'+id).digest('hex');
 }

 async pendingAtTable(tableId:number) {
   return this.db.query(`SELECT p.id AS reference,p.provider,p.amount,
     array_agg(o.order_id ORDER BY o.order_id) AS "orderIds"
     FROM payment_transactions p JOIN payment_transaction_orders o ON o.payment_transaction_id=p.id
     WHERE p.table_id=$1 AND p.status='PENDING' AND p.confirmed_at IS NULL
       AND p.provider IN ('VNPAY','STRIPE')
     GROUP BY p.id ORDER BY p.created_at`,[tableId]);
 }

 cancelCustomerCheckout(id:string, token:unknown, ip:string) {
   if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
       !timingSafeEqual(Buffer.from(token),Buffer.from(this.cancelToken(id)))) {
     throw new ForbiddenException('Phiên này chỉ có thể hủy trên trình duyệt đã tạo hoặc tại quầy.');
   }
   return this.cancelCheckout(id,ip);
 }

 cancelCustomerCheckoutToken(id:string, token:unknown) {
   if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
       !timingSafeEqual(Buffer.from(token),Buffer.from(this.cancelToken(id)))) {
     throw new ForbiddenException('Phiên này chỉ có thể đổi trên trình duyệt đã tạo.');
   }
 }

 changeCustomerCheckout(id:string, token:unknown, provider:PaymentProvider, ip:string) {
   this.cancelCustomerCheckoutToken(id,token);
   return this.changeCheckout(id,provider,ip,'customer');
 }

 private vnpCreated(expires:Date|string) {
   // The same timestamp must be used for the original URL and QueryDr.
   return dateFormat(getDateInGMT7(new Date(new Date(expires).getTime()-30*60_000)));
 }

 private async checkVnpBeforeCancel(p:Payment,ip:string) {
   const ref=p.single_order ? p.orderIds[0]+'-'+p.id : p.id;
   const unknown='Chưa xác minh được kết quả VNPay. Chưa thể đổi phương thức. Vui lòng kiểm tra lại.';
   let timer:NodeJS.Timeout|undefined;
   try {
     const reply=await Promise.race([
       this.vnpayService.queryDr({
         vnp_RequestId:randomUUID().replaceAll('-',''),vnp_TxnRef:ref,
         vnp_TransactionDate:this.vnpCreated(p.expires_at),vnp_CreateDate:dateFormat(getDateInGMT7(new Date())),
         vnp_IpAddr:ip,vnp_OrderInfo:'Truy van giao dich '+ref,vnp_TransactionNo:0,
       }),
       new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Timeout')),4500);}),
     ]);
     const code=String(reply.vnp_TransactionStatus).padStart(2,'0');
     if (!reply.vnp_SecureHash || !reply.isVerified || !reply.isSuccess ||
         reply.vnp_TxnRef!==ref || Number(reply.vnp_Amount)!==Math.round(Number(p.amount)*100) ||
         String(reply.vnp_TransactionType).padStart(2,'0')!=='01') throw new Error(unknown);
     if (code==='00' && reply.vnp_TransactionNo) {
       await this.vnp({vnp_TxnRef:ref,vnp_Amount:String(reply.vnp_Amount),vnp_ResponseCode:'00',
         vnp_TransactionStatus:'00',vnp_TransactionNo:String(reply.vnp_TransactionNo)});
       return;
     }
     // 01: unfinished, 02: failed. QueryDr does not invalidate a VNPay URL.
     if (!['01','02'].includes(code)) throw new Error(unknown);
   } catch {
     throw new ServiceUnavailableException(unknown);
   } finally {clearTimeout(timer);}
   await this.abort(p.id,'Checkout cancelled for method change',PaymentStatus.CANCELLED);
 }

 private async verifyVnpForMethodChange(p:Payment, ip:string) {
   const ref=p.single_order?p.orderIds[0]+'-'+p.id:p.id;
   const unknown='Chưa xác minh được kết quả VNPay. Chưa thể đổi phương thức. Vui lòng kiểm tra lại.';
   let timer:NodeJS.Timeout|undefined;
   try{
     const reply=await Promise.race([
       this.vnpayService.queryDr({
         vnp_RequestId:randomUUID().replaceAll('-',''),vnp_TxnRef:ref,
         vnp_TransactionDate:this.vnpCreated(p.expires_at),vnp_CreateDate:dateFormat(getDateInGMT7(new Date())),
         vnp_IpAddr:ip,vnp_OrderInfo:'Truy van giao dich '+ref,vnp_TransactionNo:0,
       }),
       new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Timeout')),4500);}),
     ]);
     const code=String(reply.vnp_TransactionStatus).padStart(2,'0');
     if(!reply.vnp_SecureHash||!reply.isVerified||!reply.isSuccess||
       reply.vnp_TxnRef!==ref||Number(reply.vnp_Amount)!==Math.round(Number(p.amount)*100)||
       String(reply.vnp_TransactionType).padStart(2,'0')!=='01')throw new Error(unknown);
     if(code==='00'&&reply.vnp_TransactionNo){
       await this.vnp({vnp_TxnRef:ref,vnp_Amount:String(reply.vnp_Amount),vnp_ResponseCode:'00',
         vnp_TransactionStatus:'00',vnp_TransactionNo:String(reply.vnp_TransactionNo)});
       return 'PAID';
     }
     if(['01','02'].includes(code))return 'SAFE_TO_TRANSFER';
     throw new Error(unknown);
   }catch(e){
     if(e instanceof HttpException)throw e;
     throw new ServiceUnavailableException(unknown);
   }finally{clearTimeout(timer);}
 }

 async cancelCheckout(id:string,ip:string) {
   const p=await this.db.transaction(m=>this.locked(m,id));
   if (!p || !['VNPAY','STRIPE'].includes(p.provider)) throw new NotFoundException('Không tìm thấy phiên thanh toán.');
   if (p.status===PaymentStatus.PENDING && !p.confirmed_at) {
     if (p.provider==='STRIPE') await this.cancelStaffStripePayment(id);
     else await this.checkVnpBeforeCancel(p,ip);
   }
   // A callback can win the row lock while the gateway request is in flight.
   // Only allow a retry after Ordering has committed the failure event.
   for (let n=0;n<10;n++) {
     const [state]=await this.db.query('SELECT status,confirmed_at FROM payment_transactions WHERE id=$1',[id]);
     if (state?.confirmed_at || state?.status==='SUCCESS')
       throw new ConflictException('Đã nhận thông báo thu tiền. Không thanh toán lại. Vui lòng kiểm tra đơn tại quầy.');
     if (!['FAILED','CANCELLED','EXPIRED'].includes(state?.status))
       throw new ConflictException('Giao dịch đang xử lý. Chưa thể đổi phương thức.');
     const result=await this.ordering('result',{id});
     if (result.eventId && result.succeeded===false) return {released:true};
     await wait(180);
   }
   throw new ConflictException('Đang giải phóng đơn. Vui lòng kiểm tra lại sau ít giây.');
 }

 // Persist the switch before contacting Ordering. The old reference is terminal
 // for settlement, but no failure event must release its reservations.
 private async transferCheckout(p:Payment, provider:PaymentProvider, target:'staff'|'customer', ip:string) {
   const nextId=await this.db.transaction(async m=>{
     const current=await this.locked(m,p.id);
     if(!current || current.confirmed_at) throw new ConflictException('Đã nhận tiền ở phiên cũ.');
     const [prior]=await m.query(`SELECT id,next_method AS method,target FROM payment_attempts WHERE previous_id=$1
       UNION ALL SELECT id,provider::text,checkout_target FROM payment_transactions WHERE replaces_id=$1`,[p.id]);
     if(prior){
       if(prior.method!==provider || prior.target!==target)throw new ConflictException('Phiên đã được chuyển ở kênh khác.');
       return prior.id as string;
     }
     if(current.status!==PaymentStatus.PENDING || p.status!==PaymentStatus.PENDING)
       throw new ConflictException('Phiên cũ đã kết thúc. Vui lòng kiểm tra lại đơn.');
     await this.lockOrders(m,current.orderIds);
     if(await this.blocked(m,current.orderIds,current.id)) throw new ConflictException('Payment under review');
     const id=randomUUID();
     await m.query(`INSERT INTO payment_attempts(id,previous_id,next_method,target,retry_at)
       VALUES($1,$2,$3,$4,now()+interval '1 minute')`,[id,p.id,provider,target]);
     await m.query("UPDATE payment_transactions SET status='CANCELLED',failure_reason='Checkout method changed',updated_at=now() WHERE id=$1",[p.id]);
     return id;
   });
   await this.resumeTransfer(nextId);
   const [next]=await this.db.query(`SELECT *,table_id AS "tableId",
     gateway_transaction_no AS "gatewayTransactionNo",checkout_table_code AS "tableCode"
     FROM payment_transactions WHERE id=$1 AND status='PENDING' AND confirmed_at IS NULL AND expires_at>now()`,[nextId]);
   if(!next)throw new ConflictException('Phiên thay thế đã đóng hoặc cần đối soát.');
   return this.buildChangedPaymentUrl(next,{tableId:p.tableId,tableCode:next.tableCode,orderIds:p.orderIds,amount:p.amount},ip,target);
 }

 private async resumeTransfer(id:string) {
   await this.db.transaction(async m=>{
     const [attempt]=await m.query('SELECT * FROM payment_attempts WHERE id=$1 AND previous_id IS NOT NULL FOR UPDATE',[id]);
     if(!attempt)return;
     const old=await this.locked(m,attempt.previous_id);
     if(!old) throw new ConflictException('Missing prior checkout');
     await this.lockOrders(m,old.orderIds);
     if(old.confirmed_at || old.status!==PaymentStatus.CANCELLED || await this.blocked(m,old.orderIds,old.id)){
       // A late receipt blocks any new payment. Neither ID can refer to an issued replacement here.
       await this.ordering('abandon',{id});
       await this.ordering('abandon',{id:old.id});
       await m.query('DELETE FROM payment_attempts WHERE id=$1',[id]);
       return;
     }
     const q:Quote=await this.ordering('transfer',{previousId:old.id,id,tableId:old.tableId,
       method:attempt.next_method,previousMethod:old.provider,orderIds:old.orderIds,amount:old.amount});
     if(q.tableId!==old.tableId || q.amount!==old.amount || q.orderIds.join()!==old.orderIds.join())
       throw new ConflictException('Unexpected transfer result');
     await m.query(`INSERT INTO payment_transactions
       (id,provider,table_id,amount,expires_at,single_order,replaces_id,checkout_target,checkout_table_code)
       VALUES($1,$2,$3,$4,now()+interval '30 minutes',$5,$6,$7,$8)`,
       [id,attempt.next_method,q.tableId,q.amount,old.single_order,old.id,attempt.target,q.tableCode]);
     await m.query('INSERT INTO payment_transaction_orders SELECT $1,unnest($2::int[])',[id,q.orderIds]);
     await m.query('DELETE FROM payment_attempts WHERE id=$1',[id]);
   });
 }

 private async buildChangedPaymentUrl(p:Payment&{gatewayTransactionNo:string|null;tableCode:string}, quote:{tableId:number;tableCode:string;orderIds:number[];amount:number}, ip:string, target:'staff'|'customer'){
   let paymentUrl:string='';
   if(p.provider===PaymentProvider.VNPAY){
     const callback=new URL(this.configService.getOrThrow<string>(target==='customer'?'customerAppUrl':'vnpay.returnUrl'));
     if(target==='customer'){callback.searchParams.set('tableCode',p.tableCode);callback.searchParams.set('paymentReturn','vnpay')}
     paymentUrl=this.vnpayService.buildPaymentUrl({
       vnp_CreateDate:this.vnpCreated(p.expires_at),vnp_Amount:quote.amount,
       vnp_OrderInfo:'Thanh toan '+quote.orderIds.length+' don hang',
       vnp_TxnRef:p.single_order?quote.orderIds[0]+'-'+p.id:p.id,
       vnp_IpAddr:ip,vnp_ReturnUrl:callback.toString(),vnp_ExpireDate:dateFormat(getDateInGMT7(new Date(p.expires_at))),
     });
   }else{
     if(!p.gatewayTransactionNo){
       const session=await this.stripePaymentService.createCheckoutSession(p.id,String(p.tableId),p.tableCode,quote.orderIds.length,quote.amount,target);
       await this.db.query('UPDATE payment_transactions SET gateway_transaction_no=$2,expires_at=$3 WHERE id=$1',[p.id,session.id,new Date(session.expires_at*1000)]);
       paymentUrl=session.url??'';
     }else{
       const session=await this.stripePaymentService.retrieveCheckoutSession(p.gatewayTransactionNo);
       paymentUrl=session.url??'';
     }
     if(!paymentUrl)throw new ServiceUnavailableException('Stripe session unavailable');
   }
   return {provider:p.provider,reference:p.id,amount:quote.amount,orderCount:quote.orderIds.length,paymentUrl,...(target==='customer'?{cancelToken:this.cancelToken(p.id)}:{})};
 }

 async changeCheckout(id:string, provider:PaymentProvider, ip:string, target:'staff'|'customer') {
   if(![PaymentProvider.VNPAY,PaymentProvider.STRIPE].includes(provider))throw new BadRequestException('Invalid destination payment method');
   const p=await this.db.transaction(m=>this.locked(m,id));
   if(!p||!['VNPAY','STRIPE'].includes(p.provider))throw new NotFoundException('Không tìm thấy phiên thanh toán.');
   if(provider===PaymentProvider.STRIPE)this.stripePaymentService.assertConfigured();
   if(provider===p.provider)throw new ConflictException('Đã giữ nguyên phương thức thanh toán.');
   if(p.status===PaymentStatus.PENDING&&!p.confirmed_at){
      if(p.provider===PaymentProvider.STRIPE){
        if(!p.gateway_transaction_no)throw new ConflictException('Phiên thanh toán cũ chưa có mã Stripe.');
        let session=await this.stripePaymentService.retrieveCheckoutSession(p.gateway_transaction_no);
        if(session.status==='open')session=await this.stripePaymentService.expireCheckoutSession(session.id);
        if(session.status==='complete'&&session.payment_status==='paid'){
          await this.completeStripePayment(session);
          throw new ConflictException('Đã nhận tiền ở phương thức cũ.');
        }
        if(session.status!=='expired')throw new ConflictException('Phiên thanh toán cũ đang được xử lý.');
      }else{
        const result=await this.verifyVnpForMethodChange(p,ip);
        if(result==='PAID')throw new ConflictException('Đã nhận tiền ở phương thức cũ.');
     }
   }
   const [state]=await this.db.query('SELECT status,confirmed_at FROM payment_transactions WHERE id=$1',[id]);
   if(state?.confirmed_at||state?.status==='SUCCESS')throw new ConflictException('Đã nhận tiền ở phương thức cũ.');
   return this.transferCheckout(p,provider,target,ip);
 }

  async cancelStaffStripePayment(paymentId: string, automatic=false): Promise<VnpayReturn> {

 const [payment]=await this.db.query('SELECT *,gateway_transaction_no AS "gatewayTransactionNo" FROM payment_transactions WHERE id=$1',[paymentId]);
    if (!payment || payment.provider !== PaymentProvider.STRIPE) {
      throw new NotFoundException('Stripe payment transaction not found');
    }

    if (payment.status !== PaymentStatus.PENDING) {
      return {
        isSuccess: payment.status === PaymentStatus.SUCCESS,
        message:
          payment.status === PaymentStatus.SUCCESS
            ? 'Payment successful'
            : 'Payment transaction is not pending',
      };
    }
    if (!payment.gatewayTransactionNo) {
      throw new ConflictException('Stripe Checkout session is not available');
    }

    let session = await this.stripePaymentService.retrieveCheckoutSession(
      payment.gatewayTransactionNo,
    );
    if (session.status === 'open') {
      session = await this.stripePaymentService.expireCheckoutSession(
        session.id,
      );
    }
    if (session.status === 'complete' && session.payment_status === 'paid') {
      return this.completeStripePayment(session);
    }
    if (session.status === 'expired') {
      await this.failStripePayment(session, automatic?'Checkout canceled for review':'Checkout canceled by cashier');
      return { isSuccess: false, message: 'Payment was canceled' };
    }

    return {
      isSuccess: false,
      message: 'Stripe payment is still processing',
    };
  }


 async handleStripeWebhook(payload:Buffer|undefined,signature:string|undefined){
 const event=this.stripePaymentService.constructWebhookEvent(payload,signature);
 const session=event.data.object as Stripe.Checkout.Session;
 switch(event.type){
 case 'checkout.session.completed':
 case 'checkout.session.async_payment_succeeded':await this.completeStripePayment(session,event.id);break;
 case 'checkout.session.async_payment_failed':
 case 'checkout.session.expired':await this.failStripePayment(session,event.type,event.id);break;
 }
 }
 private async locked(m:EntityManager,id:string):Promise<Payment|undefined>{
 const [row]=await m.query(`SELECT *,table_id AS "tableId",ARRAY(SELECT order_id FROM payment_transaction_orders WHERE payment_transaction_id=$1 ORDER BY order_id) AS "orderIds" FROM payment_transactions WHERE id=$1 FOR UPDATE`,[id]);
 if(row)row.amount=Number(row.amount);
 return row;
 }
 // Serialize overlapping checkouts, even when only one order is shared.
 private async lockOrders(m:EntityManager,ids:number[]){
   for(const id of [...ids].sort((a,b)=>a-b))
     await m.query('SELECT pg_advisory_xact_lock(7132,$1::int)',[id]);
 }
 private async blocked(m:EntityManager,ids:number[],except?:string){
   const rows=await m.query(`SELECT 1 FROM payment_transaction_orders o
     JOIN payment_transactions p ON p.id=o.payment_transaction_id
     LEFT JOIN payment_exceptions e ON e.payment_id=p.id
     WHERE o.order_id=ANY($1::int[]) AND p.id IS DISTINCT FROM $2::uuid
       AND (p.status='SUCCESS' OR e.status='REQUIRES_REVIEW'
         OR (p.status='PENDING' AND p.confirmed_at IS NOT NULL)) LIMIT 1`,[ids,except??null]);
   return rows.length>0;
 }
 private async applyReceipt(m:EntityManager,p:Payment):Promise<string|undefined>{
   await this.lockOrders(m,p.orderIds);
   let cause:string|undefined;
   if(await this.blocked(m,p.orderIds,p.id))cause='OVERLAPPING_RECEIPT';
   else if(p.status!==PaymentStatus.PENDING||Number(p.confirmed_at)>=new Date(p.expires_at).getTime())cause='LATE_SUCCESS';
   else {
     let result;
     try { result=await this.ordering('result',{id:p.id}); }
     catch { return 'Verification pending'; }
     const holds=result.holds;
     if(!Array.isArray(holds)&&!result.eventId)return 'Verification pending';
     if(!holds?.length||holds.length!==p.orderIds.length||
       holds.some((h,i)=>!h.payable||h.order_id!==p.orderIds[i]||h.method!==p.provider||h.table_id!==p.tableId)||
       holds.reduce((sum,h)=>sum+Math.round(Number(h.amount)*100),0)!==Math.round(p.amount*100))
       cause='INVALID_RESERVATION';
   }
   if(!cause){
     await this.finish(m,p,true);
     return;
   }
   const previous=p.status===PaymentStatus.PENDING&&cause==='LATE_SUCCESS'?PaymentStatus.EXPIRED:p.status;
   await m.query("UPDATE payment_transactions SET status='SUCCEEDED_LATE',paid_at=confirmed_at,updated_at=now() WHERE id=$1",[p.id]);
   await m.query('INSERT INTO payment_exceptions(payment_id,exception_type,previous_status,amount) VALUES($1,$2,$3,$4)',[p.id,cause,previous,p.amount]);
   await this.emitPayment(m,p,review);
   return 'Payment requires review';
 }
 private async abort(id:string,reason:string,status=PaymentStatus.FAILED){
 await this.db.transaction(async m=>{
 const p=await this.locked(m,id);
 if(p?.status===PaymentStatus.PENDING&&!p.confirmed_at)await this.finish(m,p,false,reason,undefined,status);
 });
 }
 private async settle(id:string,provider:PaymentProvider,externalId:string|undefined,verify:(p:Payment)=>{ok:boolean;reason?:string;ref?:string;invalid?:string;failedStatus?:PaymentStatus}):Promise<VnpayReturn>{
 if(!isUUID(id))return {isSuccess:false,message:'Payment transaction not found'};
 return this.db.transaction(async m=>{
 const p=await this.locked(m,id);
 if(!p||p.provider!==provider)return {isSuccess:false,message:'Payment transaction not found'};
 const checked=verify(p);
 if(checked.invalid)return {isSuccess:false,message:checked.invalid};
 if(externalId){
 const rows=await m.query('INSERT INTO payment_webhook_events(provider,external_id,payment_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING external_id',[provider,externalId,id]);
 if(!rows.length){
   const [prior]=await m.query('SELECT payment_id FROM payment_webhook_events WHERE provider=$1 AND external_id=$2',[provider,externalId]);
   if(prior.payment_id!==id)throw new ConflictException('Webhook mismatch');
 }
 }
 if(p.status===PaymentStatus.SUCCEEDED_LATE)return {isSuccess:false,message:'Payment requires review'};
 if(p.status!==PaymentStatus.SUCCESS){
   if(p.confirmed_at)return {isSuccess:false,message:'Verification pending'};
   if(!checked.ok){
     if(p.status===PaymentStatus.PENDING)await this.finish(m,p,false,checked.reason,checked.ref,checked.failedStatus);
     return {isSuccess:false,message:checked.reason};
   }
   const [[receipt]]=await m.query(`UPDATE payment_transactions SET confirmed_at=clock_timestamp(),receipt_context=$3,
     gateway_transaction_no=coalesce($2,gateway_transaction_no) WHERE id=$1 RETURNING confirmed_at`,[id,checked.ref??null,carrier()]);
   p.confirmed_at=receipt.confirmed_at;
   const message=await this.applyReceipt(m,p);
   if(message)return {isSuccess:false,message};
 }
 const data=p.single_order?{orderId:p.orderIds[0],amount:p.amount}:{orderCount:p.orderIds.length,amount:p.amount};
 return {isSuccess:true,message:'Payment successful',data};
 });
 }
 private completeStripePayment(s:Stripe.Checkout.Session,eventId?:string,reason?:string){
 const id=s.metadata?.paymentId;
 if(!id)throw new BadRequestException('Missing payment metadata');
 return this.settle(id,PaymentProvider.STRIPE,eventId,p=>{
 if(s.id!==p.gateway_transaction_no||String(s.metadata?.tableId)!==String(p.tableId)||s.client_reference_id!==id)throw new ConflictException('Stripe session mismatch');
 if(s.currency!=='vnd'||s.amount_total!==p.amount)throw new BadRequestException('Invalid payment amount');
 if(reason)return {ok:false,reason,failedStatus:reason.startsWith('Checkout canceled')?PaymentStatus.CANCELLED:s.status==='expired'?PaymentStatus.EXPIRED:PaymentStatus.FAILED};
 if(s.status!=='complete'||s.payment_status!=='paid')return {ok:false,invalid:'Stripe has not confirmed this payment yet'};
 return {ok:true};
 });
 }
 private failStripePayment(s:Stripe.Checkout.Session,reason:string,id?:string){return this.completeStripePayment(s,id,reason)}
 private vnp(q:Query){
 const id=String(q.vnp_TxnRef).replace(/^\d+-([0-9a-f]{8}-)/i,'$1');
 return this.settle(id,PaymentProvider.VNPAY,[id,q.vnp_TransactionNo,q.vnp_ResponseCode,q.vnp_TransactionStatus].join('/'),p=>{
 if(q.vnp_TxnRef!==(p.single_order?p.orderIds[0]+'-'+p.id:p.id))return {ok:false,invalid:'Invalid request'};
 if(Number(q.vnp_Amount)!==Math.round(p.amount*100)||(q.vnp_CurrCode&&q.vnp_CurrCode!=='VND'))return {ok:false,invalid:'Invalid amount'};
 if(!q.vnp_ResponseCode||!q.vnp_TransactionStatus)return {ok:false,invalid:'Invalid request'};
 if(q.vnp_ResponseCode==='00'&&q.vnp_TransactionStatus==='00'&&!q.vnp_TransactionNo?.trim())return {ok:false,invalid:'Invalid request'};
 return q.vnp_ResponseCode==='00'&&q.vnp_TransactionStatus==='00'?{ok:true,ref:q.vnp_TransactionNo}:{ok:false,reason:'Payment was not completed'};
 });
 }
 async handleVnpayReturn(q:Query){
 if(!(await this.vnpayService.verifyReturnUrl(q as any)).isVerified)return {isSuccess:false,message:'Invalid signature',data:undefined};
 return this.vnp(q);
 }
 async handleVnpayIpn(q:Query):Promise<VnpayIpnResponse>{
 if(!(await this.vnpayService.verifyIpnCall(q as any)).isVerified)return {RspCode:'97',Message:'Fail checksum'};
 const result=await this.vnp(q);
 if(result.message==='Payment requires review'||result.message==='Verification pending'||result.isSuccess||result.message==='Payment was not completed')return {RspCode:'00',Message:'Confirm Success'};
 if(result.message==='Invalid amount')return {RspCode:'04',Message:'Invalid amount'};
 if(result.message==='Payment transaction not found')return {RspCode:'01',Message:'Order not found'};
 if(result.message==='Payment transaction is not pending')return {RspCode:'02',Message:'Order already confirmed'};
 if(result.message==='Payment transaction expired')return {RspCode:'99',Message:'Payment expired'};
 return {RspCode:'99',Message:'Invalid request'};
 }
 async listReviews(){
   return this.db.query(`SELECT e.*,p.provider,p.gateway_transaction_no,p.confirmed_at,
     ARRAY(SELECT order_id FROM payment_transaction_orders WHERE payment_transaction_id=p.id ORDER BY order_id) AS order_ids
     FROM payment_exceptions e JOIN payment_transactions p ON p.id=e.payment_id
     WHERE e.status='REQUIRES_REVIEW' ORDER BY e.created_at`);
 }
 async recordRefund(paymentId:string,dto:{status:'REFUND_PENDING'|'REFUND_FAILED'|'REFUNDED';amount:number;reason?:string;reference?:string}){
 return this.db.transaction(async m=>{
 const [payment]=await m.query(
 "SELECT id,status,amount FROM payment_transactions WHERE id=$1 FOR UPDATE",
 [paymentId],
 );
 if(!payment)throw new NotFoundException('Payment transaction not found');
 if(payment.status===PaymentStatus.SUCCEEDED_LATE){
   if(dto.amount!==Number(payment.amount))throw new ConflictException('Late payments require full refund');
   if(dto.status==='REFUNDED'){
     if(!dto.reference?.trim())throw new BadRequestException('Refund reference required');
     await m.query(`UPDATE payment_exceptions SET status='RESOLVED',resolved_at=now(),resolution=$2
       WHERE payment_id=$1 AND status='REQUIRES_REVIEW'`,[paymentId,'REFUNDED '+dto.reference]);
   }
 }else if(payment.status!==PaymentStatus.SUCCESS)throw new ConflictException('Only successful payments can be refunded');
 if(!Number.isFinite(dto.amount)||dto.amount<=0||dto.amount>Number(payment.amount)){
 throw new BadRequestException('Refund amount must be greater than zero and not exceed the payment amount');
 }
 const [existing]=await m.query(
 'SELECT id,payment_id AS "paymentId",amount,status,reason,reference,created_at AS "createdAt",updated_at AS "updatedAt" FROM payment_refunds WHERE payment_id=$1',
 [paymentId],
 );
 if(existing){
 if(Number(existing.amount)!==dto.amount)throw new ConflictException('Refund amount differs from the existing refund request');
 if(payment.status===PaymentStatus.SUCCEEDED_LATE&&existing.status==='REFUNDED'&&(dto.status!==existing.status||dto.reference!==existing.reference))
   throw new ConflictException('Refund already resolved');
 if(dto.status!==existing.status){
 const [[updated]]=await m.query(
 `UPDATE payment_refunds SET status=$2,reason=COALESCE($3,reason),reference=COALESCE($4,reference),updated_at=now()
  WHERE payment_id=$1
  RETURNING id,payment_id AS "paymentId",amount,status,reason,reference,created_at AS "createdAt",updated_at AS "updatedAt"`,
 [paymentId,dto.status,dto.reason??null,dto.reference??null],
 );
 return updated;
 }
 return existing;
 }
 const refundId=randomUUID();
 const [refund]=await m.query(
 `INSERT INTO payment_refunds(id,payment_id,amount,status,reason,reference)
  VALUES($1,$2,$3,$4,$5,$6)
  ON CONFLICT(payment_id) DO UPDATE SET
    amount=EXCLUDED.amount,
    status=EXCLUDED.status,
    reason=COALESCE(EXCLUDED.reason,payment_refunds.reason),
    reference=COALESCE(EXCLUDED.reference,payment_refunds.reference),
    updated_at=now()
  RETURNING id,payment_id AS "paymentId",amount,status,reason,reference,created_at AS "createdAt",updated_at AS "updatedAt"`,
 [refundId,paymentId,dto.amount,dto.status,dto.reason??null,dto.reference??null],
 );
 return refund;
 });
 }
 private async reconcile(){
 if(this.busy)return;
 this.busy=true;
 try{
 const receipts=await this.db.query("SELECT id FROM payment_transactions WHERE status='PENDING' AND confirmed_at IS NOT NULL ORDER BY updated_at LIMIT 20");
 for(const {id} of receipts)await this.db.transaction(async m=>{
   const p=await this.locked(m,id);
   if(p?.status===PaymentStatus.PENDING&&p.confirmed_at){
     await m.query('UPDATE payment_transactions SET updated_at=now() WHERE id=$1',[id]);
     await messageSpan('resume','payment.receipt',id,p.receipt_context,()=>this.applyReceipt(m,p));
   }
 });
 // The provider must confirm expiry. A paid session goes through settlement instead.
 const openStripe=await this.db.query(`
   SELECT p.id FROM payment_transactions p
   WHERE p.provider='STRIPE' AND p.status='PENDING' AND p.confirmed_at IS NULL
     AND p.gateway_transaction_no IS NOT NULL AND EXISTS (
       SELECT 1 FROM payment_transaction_orders active
       JOIN payment_transaction_orders other USING(order_id)
       JOIN payment_exceptions e ON e.payment_id=other.payment_transaction_id
       WHERE active.payment_transaction_id=p.id AND e.status='REQUIRES_REVIEW'
     ) LIMIT 20`);
 for(const {id} of openStripe){
   try { await this.cancelStaffStripePayment(id,true); }
   catch { this.logger.warn('Verify open Stripe checkout '+id); }
 }
 const releases=await this.db.query("SELECT payment_id FROM payment_exceptions WHERE status='RESOLVED' AND released_at IS NULL LIMIT 20");
 for(const {payment_id:id} of releases){
   await this.ordering('abandon',{id});
   await this.db.query('UPDATE payment_exceptions SET released_at=now() WHERE payment_id=$1',[id]);
 }
 const transfers=await this.db.query(`SELECT id FROM payment_attempts
   WHERE previous_id IS NOT NULL AND retry_at<=now() ORDER BY retry_at LIMIT 20`);
 for(const {id} of transfers){
   try{await this.resumeTransfer(id);}
   catch(error){
     this.logger.warn('Checkout transfer pending '+id+': '+(error as Error).message);
     await this.db.query("UPDATE payment_attempts SET retry_at=now()+interval '30 seconds' WHERE id=$1",[id]);
   }
 }
 const abandoned=await this.db.query("SELECT id FROM payment_attempts WHERE previous_id IS NULL AND started_at<now()-interval '1 minute' LIMIT 20");
 for(const {id} of abandoned)await this.db.transaction(async m=>{
 const locked=await m.query('SELECT id FROM payment_attempts WHERE id=$1 FOR UPDATE',[id]);
 if(!locked.length)return;
 await this.ordering('abandon',{id});
 await m.query('DELETE FROM payment_attempts WHERE id=$1',[id]);
 });
 const due=await this.db.query(`SELECT id,aggregate_id FROM payment_outbox_events WHERE event_type<>'payment.payment.requires_review' AND status='published' AND checked_at IS NULL AND published_at<now()-interval '1 minute' ORDER BY published_at LIMIT 20`);
 for(const row of due){
 const result=await this.ordering('result',{id:row.aggregate_id});
 if(result.eventId===row.id)await this.db.query('UPDATE payment_outbox_events SET checked_at=now() WHERE id=$1',[row.id]);
 else {
 this.logger.warn('Payment not applied '+row.aggregate_id);
 await this.db.query(`UPDATE payment_outbox_events SET status=CASE WHEN retry_count>=5 THEN 'parked' ELSE 'pending' END,retry_count=retry_count+1,available_at=now() WHERE id=$1 AND status='published'`,[row.id]);
 }
 }
 const expired=await this.db.query("SELECT id,provider,gateway_transaction_no FROM payment_transactions WHERE status='PENDING' AND confirmed_at IS NULL AND expires_at<now() LIMIT 20");
 for(const row of expired){
 if(row.provider==='STRIPE'&&row.gateway_transaction_no){
 const s=await this.stripePaymentService.retrieveCheckoutSession(row.gateway_transaction_no);
 if(s.payment_status==='paid')await this.completeStripePayment(s);
 else if(s.status==='expired')await this.failStripePayment(s,'Expired');
 }else if(row.provider==='VNPAY'){
 await this.abort(row.id,'VNPay payment expired',PaymentStatus.EXPIRED);
 }else this.logger.warn('Unconfirmed payment, verify before release '+row.id);
 }
 }catch(e){this.logger.warn('Reconciliation: '+(e as Error).message)}
 finally{this.busy=false}
 }
}
