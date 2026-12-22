const assert=require('node:assert/strict');
const {once}=require('node:events');
const {randomUUID,createHmac}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
module.exports=async({env,headers,call,ordering,payment,launch,children,body,tableId})=>{
 const base=env.PAYMENT_URL+'/api/payments/', orders=env.ORDERING_URL+'/api/orders';
 async function served(){
 const o=await call(orders,body,{},201);
 for(const status of ['PREPARING','SERVED'])await call(orders+'/'+o.id+'/status',{status},headers,200,'PATCH');
 return o;
 }
 async function eventually(sql,ids){
 for(let i=0;i<300;i++){
 if((await ordering.query(sql,[ids])).rowCount)return;
 await wait(150);
 }
 throw Error('Timeout '+sql);
 }
 await call(env.ORDERING_URL+'/api/internal/checkout/reserve',{}, {},403);
 await call(base+'checkout-table/'+tableId,{paymentMethod:'CASH'},{},401);
 const a=await served(),b=await served(),c=await served();
 const dto={tableId,orderIds:[a.id,b.id],paymentMethod:'CASH'};
 await call(base+'checkout-orders',{...dto,amount:1},headers,400);
 await call(base+'checkout-orders',{...dto,orderIds:[a.id,999999]},headers,404);
 const traceId=randomUUID().replaceAll('-','');
 const batch=await call(base+'checkout-orders',dto,{...headers,traceparent:'00-'+traceId+'-0123456789abcdef-01'});
 if(env.TRACE_TEST_JAEGER){
   const {rows:[event]}=await payment.query("SELECT id,trace_context FROM payment_outbox_events WHERE payload->'data'->'orderIds' @> $1::jsonb",[JSON.stringify(dto.orderIds)]);
   assert.equal(event.trace_context.traceparent.split('-')[1],traceId);
   await require('./trace.cjs')(env.TRACE_TEST_JAEGER,traceId,event.id);
 }
 assert.equal(batch.length,2);
 assert(batch.every(o=>o.status==='PAID'&&o.paymentMethod==='CASH'));
 assert.equal((await ordering.query('select status from tables')).rows[0].status,'OCCUPIED');
 assert.equal((await call(base+'checkout-table/'+tableId,{paymentMethod:'TRANSFER'},headers)).length,1);
 assert.equal((await ordering.query('select status from tables')).rows[0].status,'AVAILABLE');
 console.log('PASS split payment and full table checkout');
 const x=await served(),y=await served();
 const request={tableCode:body.tableCode,trackingCodes:[x.trackingCode,y.trackingCode],provider:'VNPAY'};
 const responses=await Promise.all([1,2].map(()=>fetch(base+'customer/checkout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)})));
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const tx=(await responses.find(r=>r.ok).json()).data;
 assert.equal(tx.amount,100000);
 await call(base+'checkout-orders',{...dto,orderIds:[x.id]},headers,409);
 await call(orders+'/'+x.id+'/status',{status:'CANCEL',cancelReason:'payment in progress'},headers,409,'PATCH');
 const ipn=async(ref,amount,code='00')=>{
 const q={vnp_Amount:String(amount*100),vnp_ResponseCode:code,vnp_TmnCode:'TEST',vnp_TransactionNo:String(Date.now()),vnp_TransactionStatus:code,vnp_TxnRef:ref};
 const data=new URLSearchParams(Object.entries(q).sort()).toString();
 const hash=createHmac('sha512',env.VNPAY_SECURE_SECRET).update(data).digest('hex');
 return base+'vnpay-ipn?'+data+'&vnp_SecureHash='+hash;
 };
 const send=async url=>(await fetch(url)).json();
 assert.equal((await send(await ipn(tx.reference,1))).RspCode,'04');
 const url=await ipn(tx.reference,tx.amount);
 const exited=once(children[2],'exit');children[2].kill();await exited;
 assert.equal((await send(url)).RspCode,'00');
 assert.equal((await send(url)).RspCode,'00');
 assert.equal((await payment.query("select * from payment_transactions where id=$1 and status='PENDING' and confirmed_at IS NOT NULL",[tx.reference])).rowCount,1);
 assert.equal((await payment.query('select * from payment_webhook_events where payment_id=$1',[tx.reference])).rowCount,1);
 await launch('ordering');
 await eventually("select 1 where (select count(*) from orders where id=any($1) and status='PAID')=2",[x.id,y.id]);
 assert.equal((await payment.query("select * from payment_transactions where id=$1 and status='SUCCESS'",[tx.reference])).rowCount,1);
 console.log('PASS concurrent checkout, cancellation guard, signed VNPay IPN, duplicate, Ordering offline');
 const z=await served();
 const payUrl=await call(base+z.id+'/pay',{},headers);
 const ref=new URL(payUrl).searchParams.get('vnp_TxnRef');
 assert(ref.startsWith(z.id+'-'));
 assert.equal((await send(await ipn(ref,50000,'24'))).RspCode,'00');
 await eventually('select 1 where not exists(select 1 from checkout_reservations where order_id=$1)',z.id);
 const id=randomUUID(),session='cs_test_'+id;
 await ordering.query("insert into checkout_reservations(order_id,payment_id,method,amount) values($1,$2,'STRIPE',50000)",[z.id,id]);
 await payment.query("insert into payment_transactions(id,provider,table_id,amount,expires_at,gateway_transaction_no) values($1,'STRIPE',$2,50000,now()+interval '30 minutes',$3)",[id,tableId,session]);
 await payment.query('insert into payment_transaction_orders values($1,$2)',[id,z.id]);
 const payload=JSON.stringify({id:'evt_'+id,type:'checkout.session.completed',data:{object:{id:session,metadata:{paymentId:id,tableId:String(tableId)},currency:'vnd',amount_total:50000,client_reference_id:id,status:'complete',payment_status:'paid'}}});
 const t=Math.floor(Date.now()/1000),signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(t+'.'+payload).digest('hex');
 for(const sig of ['bad',signature,signature]){
 const r=await fetch(base+'stripe/webhook',{method:'POST',headers:{'content-type':'application/json','stripe-signature':'t='+t+',v1='+sig},body:payload});
 assert.equal(r.status,sig==='bad'?400:200);
 }
 await eventually("select * from orders where id=$1 and status='PAID' and payment_method='STRIPE'",z.id);
 assert.equal((await payment.query('select * from payment_outbox_events where aggregate_id=$1',[id])).rowCount,1);
 const refundUrl=env.PAYMENT_URL+'/api/internal/refunds/'+id;
 const refundBody={status:'REFUND_PENDING',amount:50000,reason:'Manual test refund'};
 const refund1=await fetch(refundUrl,{method:'POST',headers:{'content-type':'application/json','x-payment-key':env.PAYMENT_INTERNAL_KEY},body:JSON.stringify(refundBody)});
 const refund2=await fetch(refundUrl,{method:'POST',headers:{'content-type':'application/json','x-payment-key':env.PAYMENT_INTERNAL_KEY},body:JSON.stringify(refundBody)});
 assert.equal(refund1.status,200);
 assert.equal(refund2.status,200);
 assert.equal((await refund1.json()).data.paymentId,id);
 assert.equal((await payment.query('select * from payment_refunds where payment_id=$1',[id])).rowCount,1);
 console.log('PASS PaymentFailed release, signed Stripe webhook, duplicate and invalid signature');
};
