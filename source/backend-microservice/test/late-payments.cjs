// Run after building payment-service. Use a disposable, empty PostgreSQL database.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { DataSource } = require('../payment-service/node_modules/typeorm');
const { PaymentsService } = require('../payment-service/dist/modules/payments/payments.service.js');
const { OutboxPublisher } = require('../payment-service/dist/messaging/outbox.publisher.js');
const { success, review } = require('../payment-service/dist/messaging/payment.contract.js');
const tableId = 1;
const url = process.env.LATE_TEST_DATABASE_URL;
assert(url && new URL(url).pathname === '/late_test');
const db = new DataSource({type:'postgres',url});
const query = (sql,args) => db.query(sql,args);
const service = new PaymentsService(db,{verifyIpnCall:async()=>({isVerified:true})},{},{});
let offline=false;
const orders = new Map();
service.ordering = async (path,{id,orderIds}) => {
  if(offline) throw Error('offline');
  if(path==='reserve')return {tableId,orderIds,amount:50000};
  if(path==='abandon')return {};
  if(path==='transfer')return {tableId,tableCode:'A1',orderIds,amount:50000,previousMethod:'VNPAY'};
  return {holds:[{order_id:orders.get(id),method:'VNPAY',table_id:tableId,amount:50000,payable:true}]};
};
async function create(order,status='PENDING',expired=false){
  const id=randomUUID();
  orders.set(id,order);
  await query(`INSERT INTO payment_transactions(id,provider,table_id,amount,status,expires_at)
    VALUES($1,'VNPAY',$2,50000,$3,now()+$4::interval)`,[id,tableId,status,expired?'-1 hour':'1 hour']);
  await query('INSERT INTO payment_transaction_orders VALUES($1,$2)',[id,order]);
  return id;
}
const ipn=(id,code='00')=>service.handleVnpayIpn({vnp_TxnRef:id,vnp_Amount:'5000000',
  vnp_ResponseCode:code,vnp_TransactionStatus:code,vnp_TransactionNo:id});
const state=async id=>(await query('SELECT status FROM payment_transactions WHERE id=$1',[id]))[0].status;
const events=async id=>(await query('SELECT event_type FROM payment_outbox_events WHERE aggregate_id=$1',[id])).map(e=>e.event_type);
async function run(){
  await db.initialize();
  for(const file of ['001-schema','003-late-payments','003-late-payments','004-tracing','008-table-code','009-transfer'])
    await query(readFileSync('payment-service/migrations/'+file+'.sql','utf8'));
  let order=1;
  for(const status of ['EXPIRED','FAILED','SUPERSEDED','CANCELLED','PENDING']){
    const id=await create(order++,status,true);
    await Promise.all([ipn(id),ipn(id)]);
    assert.equal(await state(id),'SUCCEEDED_LATE');
    assert.deepEqual(await events(id),[review]);
  }
  const old=await create(10), valid=await create(10);
  await ipn(old,'24');
  await Promise.all([ipn(valid),ipn(valid)]);
  await ipn(old);
  assert.equal(await state(valid),'SUCCESS');
  assert.deepEqual(await events(valid),[success]);
  assert.equal((await events(old)).length,2);
  assert.equal(await state(old),'SUCCEEDED_LATE');
  const a=await create(11),b=await create(11);
  await Promise.all([ipn(a),ipn(b)]);
  assert.deepEqual((await Promise.all([state(a),state(b)])).sort(),['SUCCEEDED_LATE','SUCCESS']);
  const stripe=await create(11);
  await query("UPDATE payment_transactions SET provider='STRIPE',gateway_transaction_no='cs_test' WHERE id=$1",[stripe]);
  const session={id:'cs_test',metadata:{paymentId:stripe,tableId:String(tableId)},client_reference_id:stripe,
    currency:'vnd',amount_total:50000,status:'open',payment_status:'unpaid'};
  service.stripePaymentService.retrieveCheckoutSession=async()=>session;
  service.stripePaymentService.expireCheckoutSession=async()=>({...session,status:'expired'});
  await service.reconcile();
  assert.equal(await state(stripe),'CANCELLED');
  const paid={...session,status:'complete',payment_status:'paid'};
  await assert.rejects(service.completeStripePayment({...paid,amount_total:1},'bad'));
  await service.completeStripePayment(paid,'evt1');
  await service.completeStripePayment(paid,'evt2');
  assert.equal(await state(stripe),'SUCCEEDED_LATE');
  assert.equal((await events(stripe)).length,2);
  const missing=await create(15);
  orders.delete(missing);
  await ipn(missing);
  assert.equal(await state(missing),'SUCCEEDED_LATE');
  const delayed=await create(12);
  offline=true;
  await ipn(delayed);
  assert.deepEqual(await events(delayed),[]);
  offline=false;
  await service.reconcile();
  assert.deepEqual(await events(delayed),[success]);
  const late=await create(13,'EXPIRED');
  const begin=()=>service.begin({orderIds:[13]},'VNPAY');
  const [,attempt]=await Promise.all([ipn(late),begin().catch(()=>null)]);
  await assert.rejects(begin,/under review/);
  if(attempt){
    assert.equal(await state(attempt.id),'PENDING');
    await ipn(attempt.id);
    assert.equal(await state(attempt.id),'SUCCEEDED_LATE');
  }
  await assert.rejects(service.recordRefund(late,{amount:50000,status:'REFUNDED'}));
  await service.recordRefund(late,{amount:50000,status:'REFUNDED',reference:'refund-13'});
  assert(!(await service.listReviews()).some(e=>e.payment_id===late));
  process.env.PAYMENT_INTERNAL_KEY=randomUUID();
  const publisher=new OutboxPublisher(db);
  publisher.channel={publish:async()=>{throw Error('offline')}};
  await publisher.publishOne();
  assert.equal((await query("SELECT 1 FROM payment_outbox_events WHERE retry_count=1 AND status='pending'")).length,1);
  const ip='127.0.0.1';
  const oldOrdering=service.ordering;
  service.ordering=async(path,body)=>{
    if(path==='result' && (await state(body.id))==='CANCELLED') return {eventId:randomUUID(),succeeded:false};
    return oldOrdering(path,body);
  };
  const reply=(id,status)=>({vnp_TxnRef:id,vnp_Amount:5000000,vnp_ResponseCode:'00',
    vnp_TransactionNo:123,vnp_TransactionType:'01',vnp_TransactionStatus:status,
    vnp_SecureHash:'verified-by-sdk-mock',isVerified:true,isSuccess:true});
  const pending=await create(20);
  const token=service.cancelToken(pending);
  assert.throws(()=>service.cancelCustomerCheckout(pending,'bad',ip),e=>e.getStatus()===403);
  for(const bad of [{isVerified:false},{vnp_SecureHash:''},{vnp_TxnRef:randomUUID()},
    {vnp_Amount:1},{vnp_TransactionStatus:'04'},{isSuccess:false}]){
    service.vnpayService.queryDr=async()=>({...reply(pending,'01'),...bad});
    await assert.rejects(service.cancelCustomerCheckout(pending,token,ip),e=>e.getStatus()===503);
    assert.equal(await state(pending),'PENDING');
  }
  service.vnpayService.queryDr=async q=>reply(q.vnp_TxnRef,'01');
  assert.deepEqual(await service.cancelCustomerCheckout(pending,token,ip),{released:true});
  await service.cancelCheckout(pending,ip);
  assert.equal(await state(pending),'CANCELLED');
  assert.equal((await events(pending)).length,1);
  await ipn(pending);
  assert.equal(await state(pending),'SUCCEEDED_LATE');
  await assert.rejects(service.cancelCheckout(pending,ip),e=>e.getStatus()===409);
  const race=await create(21);
  service.vnpayService.queryDr=async()=>{await ipn(race);return reply(race,'01')};
  await assert.rejects(service.cancelCheckout(race,ip),e=>e.getStatus()===409);
  assert.equal(await state(race),'SUCCESS');
  assert.deepEqual(await events(race),[success]);
  const collected=await create(22);
  service.vnpayService.queryDr=async()=>reply(collected,'00');
  await assert.rejects(service.cancelCheckout(collected,ip),e=>e.getStatus()===409);
  assert.equal(await state(collected),'SUCCESS');
  service.stripePaymentService.assertConfigured=()=>{};
  service.stripePaymentService.retrieveCheckoutSession=async id=>({id,url:'https://stripe.test/'+id.slice('cs_transfer_'.length)});
  const transferOld=await create(24);
  service.vnpayService.queryDr=async()=>reply(transferOld,'01');
  service.vnpayService.buildPaymentUrl=()=> 'https://gateway.test/unused';
  service.configService.getOrThrow=()=> 'https://frontend.test/vnpay-return';
  service.stripePaymentService.createCheckoutSession=async(id,tableId,tableCode,count,amount,target)=>({
    id:'cs_transfer_'+id,expires_at:Math.floor(Date.now()/1000)+1800,
    url:'https://stripe.test/'+id,
  });
  const transferA=await service.changeCheckout(transferOld,'STRIPE',ip,'staff');
  const transferB=await service.changeCheckout(transferOld,'STRIPE',ip,'staff');
  assert.equal(transferA.reference,transferB.reference);
  assert.equal(transferA.paymentUrl,transferB.paymentUrl);
  assert.equal(await state(transferOld),'CANCELLED');
  assert.equal(await state(transferA.reference),'PENDING');
  assert.equal((await query('SELECT 1 FROM payment_attempts WHERE previous_id=$1',[transferOld])).length,0);
  const interrupted=await create(25);
  service.vnpayService.queryDr=async()=>reply(interrupted,'01');
  const normal=service.ordering;
  const requests=[];
  service.ordering=async(path,body)=>{
    if(path==='transfer'){
      requests.push(body);
      if(requests.length===1)throw Error('lost transfer response');
    }
    return normal(path,body);
  };
  await assert.rejects(service.changeCheckout(interrupted,'STRIPE',ip,'staff'),/lost transfer response/);
  await query("UPDATE payment_attempts SET retry_at=now(),started_at=now()-interval '2 minutes' WHERE previous_id=$1",[interrupted]);
  await service.reconcile();
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  const resumed=await service.changeCheckout(interrupted,'STRIPE',ip,'staff');
  assert.equal(resumed.reference,requests[0].id);
  await ipn(interrupted);
  assert.equal(await state(interrupted),'SUCCEEDED_LATE');
  await assert.rejects(service.changeCheckout(interrupted,'STRIPE',ip,'staff'));
  const undelivered=await create(26);
  await ipn(undelivered);
  await query("UPDATE payment_outbox_events SET status='published',published_at=now()-interval '2 minutes' WHERE aggregate_id=$1",[undelivered]);
  await service.reconcile();
  assert.equal(await state(undelivered),'SUCCESS');
  assert.equal((await query('SELECT status FROM payment_outbox_events WHERE aggregate_id=$1',[undelivered]))[0].status,'pending');
  service.ordering=normal;
  console.log('PASS stable transfer retry, late receipt and retry of unapplied success');
  const stripeChange=await create(23);
  await query("UPDATE payment_transactions SET provider='STRIPE',gateway_transaction_no='cs_change' WHERE id=$1",[stripeChange]);
  const changeSession={...session,id:'cs_change',metadata:{paymentId:stripeChange,tableId:'1'},client_reference_id:stripeChange};
  service.stripePaymentService.retrieveCheckoutSession=async()=>changeSession;
  service.stripePaymentService.expireCheckoutSession=async()=>({...changeSession,status:'expired'});
  assert.deepEqual(await service.cancelCheckout(stripeChange,ip),{released:true});
  assert.equal(await state(stripeChange),'CANCELLED');
  console.log('PASS checkout switch, permissions, uncertain result, concurrent receipt, delayed IPN and Stripe expiry');
  console.log('PASS late payments, races, deduplication, offline recovery and refund');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.isInitialized&&db.destroy());
