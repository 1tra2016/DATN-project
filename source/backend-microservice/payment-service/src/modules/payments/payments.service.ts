import { carrier } from '../../messaging/trace.js';
import {
  ForbiddenException,
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  ConflictException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PaymentRefund } from './entities/payment-refund.entity.js';
import { DataSource, EntityManager } from 'typeorm';
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { PaymentProvider, PaymentMethod, PaymentStatus } from '@common/enums.js';
import { isUUID } from 'class-validator';
import { secret, success, failure, type PaymentEvent } from '../../messaging/payment.contract.js';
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

type Quote = { tableCode: string; tableId: number; orderIds: number[]; amount: number };
type Query = Record<string, string>;
type Session = Quote & {
  id: string;
  status: string;
  expires_at: Date;
  release_at: Date;
  single_order: boolean;
  successful_attempt_id: string | null;
};
type Attempt = Session & {
  payment_id: string;
  provider: string;
  gateway_transaction_no: string | null;
  created_at: Date;
  confirmed_at: Date | null;
  review_status: string;
};
type Verification = { ok: boolean; reason?: string; ref?: string; invalid?: string; failedStatus?: PaymentStatus; paidAt?: Date };

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private timer?: NodeJS.Timeout;
  private busy = false;
  constructor(
    private readonly db: DataSource,
    private readonly vnpayService: VnpayService,
    private readonly stripePaymentService: StripePaymentService,
    private readonly configService: ConfigService,
  ) {}
  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.reconcile(), 15000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  private async ordering(path: string, body: unknown) {
    const response = await fetch(process.env.ORDERING_URL + '/api/internal/checkout/' + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      headers: { 'content-type': 'application/json', 'x-payment-key': secret() },
      body: JSON.stringify(body),
    }).catch(() => {
      throw new ServiceUnavailableException('Ordering unavailable');
    });
    const result = await response.json();
    if (!response.ok) throw new HttpException(result, response.status);
    return result;
  }

  private async lock(m: EntityManager, id: string): Promise<Session> {
    const [p] = await m.query(
      `SELECT *,table_code AS "tableCode",table_id AS "tableId",order_ids AS "orderIds"
     FROM payment_transactions WHERE id=$1 FOR UPDATE`,
      [id],
    );
    if (!p) throw new NotFoundException('Payment not found');
    p.amount = Number(p.amount);
    return p;
  }

  private async overlaps(m: EntityManager, p: Session) {
    for (const id of [...p.orderIds].sort((a, b) => a - b)) await m.query('SELECT pg_advisory_xact_lock(7132,$1::int)', [id]);
    const rows = await m.query(
      `SELECT 1 FROM payment_transactions t JOIN payment_attempts a ON a.payment_id=t.id
     WHERE t.order_ids && $1::int[] AND t.id<>$2 AND
       (a.review_status='REQUIRES_REVIEW' OR (a.id=t.successful_attempt_id AND a.review_status='NONE')) LIMIT 1`,
      [p.orderIds, p.id],
    );
    return rows.length > 0;
  }

  private async begin(selection: { orderIds?: number[] }, method: string, single = false) {
    const id = randomUUID();
    const [pending] = await this.db.query(
      `INSERT INTO payment_transactions(id,order_ids,single_order)
     VALUES($1,$2,$3) RETURNING expires_at,release_at`,
      [id, selection.orderIds ?? [], single],
    );
    try {
      const q: Quote = await this.ordering('reserve', {
        ...selection,
        id,
        method,
        single,
        expiresAt: pending.expires_at,
        releaseAt: pending.release_at,
      });
      return await this.db.transaction(async (m) => {
        const p = await this.lock(m, id);
        if (p.status !== 'PENDING' || p.amount || p.expires_at.getTime() <= Date.now()) throw new ConflictException('Checkout expired');
        Object.assign(p, q);
        if (await this.overlaps(m, p)) throw new ConflictException('Payment already received or under review');
        await m.query(
          `UPDATE payment_transactions SET order_ids=$2,table_id=$3,table_code=$4,amount=$5,
         updated_at=now() WHERE id=$1`,
          [id, q.orderIds, q.tableId, q.tableCode, q.amount],
        );
        const attempt = await this.addAttempt(m, p, method);
        if (method === 'CASH' || method === 'TRANSFER') await this.receive(m, p, attempt, { ok: true });
        return { p, attempt };
      });
    } catch (error) {
      // A lost commit response must never release an already finalized session.
      await this.recoverInitialization(id).catch(() => this.logger.warn('Reservation recovery pending ' + id));
      throw error;
    }
  }

  private async recoverInitialization(id: string) {
    const claimed = await this.db.query(
      `UPDATE payment_transactions SET status='FAILED',updated_at=now()
     WHERE id=$1 AND amount IS NULL AND status IN ('PENDING','FAILED') RETURNING id`,
      [id],
    );
    if (!claimed[0].length) return;
    await this.ordering('abandon', { id });
    await this.db.query("UPDATE payment_transactions SET status='CANCELLED',updated_at=now() WHERE id=$1 AND status='FAILED'", [id]);
  }

  private async addAttempt(m: EntityManager, p: Session, provider: string) {
    if (p.status !== 'PENDING' || !p.amount || Date.now() >= p.expires_at.getTime()) throw new ConflictException('Checkout is no longer open');
    if (provider === 'STRIPE' && !Number.isSafeInteger(p.amount)) throw new BadRequestException('Invalid Stripe amount');
    const [row] = await m.query(
      `INSERT INTO payment_attempts(id,payment_id,provider,amount,expires_at)
     VALUES($1,$2,$3,$4,$5) RETURNING *`,
      [randomUUID(), p.id, provider, p.amount, p.expires_at],
    );
    return { ...row, amount: p.amount, orderIds: p.orderIds, tableId: p.tableId, single_order: p.single_order } as Attempt;
  }

  private async emitPayment(m: EntityManager, p: Session, method: string, eventType: PaymentEvent['eventType'], when: Date) {
    const event: PaymentEvent = {
      eventId: randomUUID(),
      version: 1,
      eventType,
      occurredAt: when.toISOString(),
      data: { paymentId: p.id, method, amount: p.amount, currency: 'VND', tableId: p.tableId, orderIds: p.orderIds },
    };
    await m.query('INSERT INTO payment_outbox_events(id,event_type,aggregate_id,payload,trace_context) VALUES($1,$2,$3,$4,$5)', [
      event.eventId,
      event.eventType,
      p.id,
      event,
      carrier(),
    ]);
  }

  private async receive(m: EntityManager, p: Session, a: Attempt, checked: Verification) {
    const collision = await this.overlaps(m, p);
    const [{ now }] = await m.query('SELECT clock_timestamp() AS now');
    const paidAt = checked.paidAt ?? now;
    const reason = p.successful_attempt_id
      ? 'DUPLICATE_PAYMENT'
      : p.status !== 'PENDING' || now >= p.release_at || (checked.paidAt && paidAt > p.expires_at)
        ? 'LATE_PAYMENT'
        : collision
          ? 'OVERLAPPING_RECEIPT'
          : null;
    await m.query(
      `UPDATE payment_attempts SET status='SUCCESS',confirmed_at=$2,paid_at=$3,
     gateway_transaction_no=coalesce($4,gateway_transaction_no),exception_type=$5,
     review_status=$6,failure_reason=NULL WHERE id=$1`,
      [a.id, now, paidAt, checked.ref ?? null, reason, reason ? 'REQUIRES_REVIEW' : 'NONE'],
    );
    if (reason) {
      if (p.status === 'PENDING') await this.end(m, p, 'EXPIRED', a.provider);
      return false;
    }
    await m.query(`UPDATE payment_transactions SET status='SUCCESS',successful_attempt_id=$2,paid_at=$3,updated_at=now() WHERE id=$1`, [
      p.id,
      a.id,
      paidAt,
    ]);
    await this.emitPayment(m, p, a.provider, success, paidAt);
    return true;
  }

  private async end(m: EntityManager, p: Session, status: 'CANCELLED' | 'EXPIRED', method: string) {
    await m.query('UPDATE payment_transactions SET status=$2,updated_at=now() WHERE id=$1', [p.id, status]);
    await m.query("UPDATE payment_attempts SET status=$2 WHERE payment_id=$1 AND status='PENDING'", [p.id, status]);
    await this.emitPayment(m, p, method, failure, new Date());
  }

  private async manual(input: { tableId: number; orderIds?: number[] }, method: PaymentMethod) {
    if (![PaymentMethod.CASH, PaymentMethod.TRANSFER].includes(method)) throw new BadRequestException('Use online checkout');
    const { p } = await this.begin(input, method);
    return this.waitForResult(p.id);
  }
  private async waitForResult(id: string) {
    const deadline = Date.now() + 4000;
    do {
      await wait(100);
      const result = await this.ordering('result', { id });
      if (result.reason) throw new ConflictException('Payment requires review');
      if (result.succeeded) return result.orders;
    } while (Date.now() < deadline);
    throw new ServiceUnavailableException('Payment recorded. Refresh order status before retrying. ' + id);
  }
  async collectAtCounter(id: string, method: PaymentMethod) {
    if (![PaymentMethod.CASH, PaymentMethod.TRANSFER].includes(method)) throw new BadRequestException('Invalid method');
    const accepted = await this.db.transaction(async (m) => {
      const p = await this.lock(m, id);
      const a = await this.addAttempt(m, p, method);
      return this.receive(m, p, a, { ok: true });
    });
    if (!accepted) throw new ConflictException('Payment requires review');
    return this.waitForResult(id);
  }
  checkoutOrders(dto: CheckoutOrdersDto) {
    return this.manual({ tableId: dto.tableId, orderIds: dto.orderIds }, dto.paymentMethod);
  }
  checkoutTable(tableId: number, dto: CheckoutTableDto) {
    return this.manual({ tableId }, dto.paymentMethod);
  }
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

  createCustomerPayment(dto: CreateCustomerPaymentDto, ip: string) {
    return this.online({ tableCode: dto.tableCode, trackingCodes: dto.trackingCodes.map((c) => c.trim()) }, dto.provider, ip, 'customer');
  }
  createStaffPayment(dto: CreateStaffPaymentDto, ip: string) {
    return this.online({ tableId: dto.tableId, orderIds: dto.orderIds }, dto.provider, ip, 'staff');
  }
  async createPaymentQr(orderId: number, ip: string) {
    return (await this.online({ orderIds: [Number(orderId)] }, PaymentProvider.VNPAY, ip, 'staff', true)).paymentUrl;
  }
  private async online(selection: object, provider: PaymentProvider, ip: string, target: 'staff' | 'customer', single = false) {
    if (provider === PaymentProvider.STRIPE) this.stripePaymentService.assertConfigured();
    const { p, attempt } = await this.begin(selection, provider, single);
    return this.redirect(p, attempt, ip, target);
  }

  async changeCheckout(id: string, provider: PaymentProvider, ip: string, target: 'staff' | 'customer') {
    if (!Object.values(PaymentProvider).includes(provider)) throw new BadRequestException('Invalid provider');
    if (provider === PaymentProvider.STRIPE) this.stripePaymentService.assertConfigured();
    const { p, attempt } = await this.db.transaction(async (m) => {
      const p = await this.lock(m, id);
      return { p, attempt: await this.addAttempt(m, p, provider) };
    });
    return this.redirect(p, attempt, ip, target);
  }

  private async redirect(p: Session, a: Attempt, ip: string, target: 'staff' | 'customer') {
    let paymentUrl: string;
    try {
      if (a.provider === 'VNPAY') {
        const callback = new URL(this.configService.getOrThrow<string>(target === 'customer' ? 'customerAppUrl' : 'vnpay.returnUrl'));
        if (target === 'customer') {
          callback.searchParams.set('tableCode', p.tableCode);
          callback.searchParams.set('paymentReturn', 'vnpay');
        }
        paymentUrl = this.vnpayService.buildPaymentUrl({
          vnp_CreateDate: dateFormat(getDateInGMT7(a.created_at)),
          vnp_Amount: p.amount,
          vnp_OrderInfo: 'Thanh toan ' + p.orderIds.length + ' don hang',
          vnp_TxnRef: p.single_order ? p.orderIds[0] + '-' + a.id : a.id,
          vnp_IpAddr: ip,
          vnp_ReturnUrl: callback.toString(),
          vnp_ExpireDate: dateFormat(getDateInGMT7(p.expires_at)),
        });
      } else {
        const s = await this.stripePaymentService.createCheckoutSession(a.id, String(p.tableId), p.tableCode, p.orderIds.length, p.amount, target);
        await this.db.query('UPDATE payment_attempts SET gateway_transaction_no=$2 WHERE id=$1', [a.id, s.id]);
        if (!s.url) throw new ServiceUnavailableException('Stripe session unavailable');
        paymentUrl = s.url;
      }
      const [active] = await this.db.query("SELECT id FROM payment_transactions WHERE id=$1 AND status='PENDING' AND expires_at>now()", [p.id]);
      if (!active) throw new ConflictException('Checkout is no longer open');
    } catch (error) {
      await this.db.query("UPDATE payment_attempts SET status='FAILED',failure_reason='Link creation failed' WHERE id=$1 AND status='PENDING'", [
        a.id,
      ]);
      // Do not close a session if another link can still be used.
      await this.db.transaction(async (m) => {
        const current = await this.lock(m, p.id);
        if (
          current.status === 'PENDING' &&
          !(await m.query("SELECT 1 FROM payment_attempts WHERE payment_id=$1 AND status='PENDING'", [p.id])).length
        )
          await this.end(m, current, 'CANCELLED', a.provider);
      });
      throw error;
    }
    return {
      provider: a.provider,
      reference: p.id,
      paymentId: p.id,
      attemptId: a.id,
      expiresAt: p.expires_at,
      releaseAt: p.release_at,
      amount: p.amount,
      orderCount: p.orderIds.length,
      paymentUrl,
      ...(target === 'customer' ? { cancelToken: this.cancelToken(p.id) } : {}),
    };
  }

  async pendingAtTable(tableId: number) {
    return this.db.query(
      `SELECT p.id AS reference,p.amount,p.order_ids AS "orderIds",a.provider,p.expires_at AS "expiresAt"
     FROM payment_transactions p JOIN LATERAL (SELECT provider FROM payment_attempts
       WHERE payment_id=p.id ORDER BY created_at DESC LIMIT 1) a ON true
     WHERE p.table_id=$1 AND p.status='PENDING' ORDER BY p.created_at`,
      [tableId],
    );
  }

  async sessionStatus(id: string, token: unknown) {
    this.cancelCustomerCheckoutToken(id, token);
    const [row] = await this.db.query(
      `SELECT status,expires_at AS "expiresAt",release_at AS "releaseAt"
     FROM payment_transactions WHERE id=$1`,
      [id],
    );
    if (!row) throw new NotFoundException('Payment not found');
    return row;
  }

  async cancelCheckout(id: string, _ip: string) {
    await this.db.transaction(async (m) => {
      const p = await this.lock(m, id);
      if (p.status === 'SUCCESS') throw new ConflictException('Payment already received');
      if (p.status !== 'PENDING') return;
      const [a] = await m.query('SELECT provider FROM payment_attempts WHERE payment_id=$1 ORDER BY created_at DESC LIMIT 1', [id]);
      if (!a) throw new ConflictException('Checkout initializing');
      await this.end(m, p, 'CANCELLED', a.provider);
    });
    const deadline = Date.now() + 4000;
    do {
      const result = await this.ordering('result', { id });
      if (result.eventId && !result.succeeded) return { released: true };
      await wait(150);
    } while (Date.now() < deadline);
    throw new ServiceUnavailableException('Đang giải phóng đơn. Vui lòng kiểm tra lại trước khi thu tiền.');
  }

  async cancelStaffStripePayment(attemptId: string) {
    const [row] = await this.db.query("SELECT gateway_transaction_no FROM payment_attempts WHERE id=$1 AND provider='STRIPE'", [attemptId]);
    if (!row?.gateway_transaction_no) throw new NotFoundException('Stripe session not found');
    return this.closeStripe(row.gateway_transaction_no);
  }
  private async closeStripe(ref: string) {
    let session = await this.stripePaymentService.retrieveCheckoutSession(ref);
    if (session.status === 'open') session = await this.stripePaymentService.expireCheckoutSession(ref);
    if (session.status === 'expired') return this.failStripePayment(session, 'Expired');
    return this.completeStripePayment(session);
  }

  private async settle(id: string, provider: PaymentProvider, verify: (p: Attempt) => Verification): Promise<VnpayReturn> {
    if (!isUUID(id)) return { isSuccess: false, message: 'Payment transaction not found' };
    return this.db.transaction(async (m) => {
      const [link] = await m.query('SELECT payment_id FROM payment_attempts WHERE id=$1 AND provider=$2', [id, provider]);
      if (!link) return { isSuccess: false, message: 'Payment transaction not found' };
      const p = await this.lock(m, link.payment_id);
      const [row] = await m.query('SELECT * FROM payment_attempts WHERE id=$1 FOR UPDATE', [id]);
      const a: Attempt = { ...row, amount: Number(row.amount), tableId: p.tableId, orderIds: p.orderIds, single_order: p.single_order };
      const checked = verify(a);
      if (checked.invalid) return { isSuccess: false, message: checked.invalid };
      if (a.confirmed_at || a.status === 'SUCCESS') {
        if (checked.ok && checked.ref && checked.ref !== a.gateway_transaction_no) throw new ConflictException('Conflicting gateway reference');
        if (p.successful_attempt_id !== id || a.review_status !== 'NONE') return { isSuccess: false, message: 'Payment requires review' };
      } else if (!checked.ok) {
        if (a.status === 'PENDING')
          await m.query('UPDATE payment_attempts SET status=$2,failure_reason=$3 WHERE id=$1', [
            id,
            checked.failedStatus ?? 'FAILED',
            checked.reason,
          ]);
        return { isSuccess: false, message: checked.reason };
      } else if (!(await this.receive(m, p, a, checked))) return { isSuccess: false, message: 'Payment requires review' };
      const data = p.single_order ? { orderId: p.orderIds[0], amount: p.amount } : { orderCount: p.orderIds.length, amount: p.amount };
      return { isSuccess: true, message: 'Payment successful', data };
    });
  }
  async getBankList() {
    return await this.vnpayService.getBankList();
  }

  async handleCustomerStripeReturn(sessionId: string) {
    if (!sessionId?.trim()) {
      throw new BadRequestException('Stripe Checkout session ID is required');
    }

    const session = await this.stripePaymentService.retrieveCheckoutSession(sessionId);
    return this.completeStripePayment(session);
  }

  // A public table code alone must never authorize cancelling another browser's payment.
  private cancelToken(id: string) {
    return createHmac('sha256', secret())
      .update('customer-cancel:' + id)
      .digest('hex');
  }

  cancelCustomerCheckout(id: string, token: unknown, ip: string) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(Buffer.from(token), Buffer.from(this.cancelToken(id)))) {
      throw new ForbiddenException('Phiên này chỉ có thể hủy trên trình duyệt đã tạo hoặc tại quầy.');
    }
    return this.cancelCheckout(id, ip);
  }

  cancelCustomerCheckoutToken(id: string, token: unknown) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(Buffer.from(token), Buffer.from(this.cancelToken(id)))) {
      throw new ForbiddenException('Phiên này chỉ có thể đổi trên trình duyệt đã tạo.');
    }
  }

  changeCustomerCheckout(id: string, token: unknown, provider: PaymentProvider, ip: string) {
    this.cancelCustomerCheckoutToken(id, token);
    return this.changeCheckout(id, provider, ip, 'customer');
  }

  async handleStripeWebhook(payload: Buffer | undefined, signature: string | undefined) {
    const event = this.stripePaymentService.constructWebhookEvent(payload, signature);
    const session = event.data.object as Stripe.Checkout.Session;
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.completeStripePayment(session, event.id);
        break;
      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired':
        await this.failStripePayment(session, event.type, event.id);
        break;
    }
  }
  private completeStripePayment(s: Stripe.Checkout.Session, eventId?: string, reason?: string) {
    const id = s.metadata?.paymentId;
    if (!id) throw new BadRequestException('Missing payment metadata');
    return this.settle(id, PaymentProvider.STRIPE, (p) => {
      if (s.id !== p.gateway_transaction_no || String(s.metadata?.tableId) !== String(p.tableId) || s.client_reference_id !== id)
        throw new ConflictException('Stripe session mismatch');
      if (s.currency !== 'vnd' || s.amount_total !== p.amount) throw new BadRequestException('Invalid payment amount');
      if (reason)
        return {
          ok: false,
          reason,
          failedStatus: reason.startsWith('Checkout canceled')
            ? PaymentStatus.CANCELLED
            : s.status === 'expired'
              ? PaymentStatus.EXPIRED
              : PaymentStatus.FAILED,
        };
      if (s.status !== 'complete' || s.payment_status !== 'paid') return { ok: false, invalid: 'Stripe has not confirmed this payment yet' };
      return { ok: true };
    });
  }
  private failStripePayment(s: Stripe.Checkout.Session, reason: string, id?: string) {
    return this.completeStripePayment(s, id, reason);
  }
  private vnp(q: Query) {
    const id = String(q.vnp_TxnRef).replace(/^\d+-([0-9a-f]{8}-)/i, '$1');
    return this.settle(id, PaymentProvider.VNPAY, (p) => {
      if (q.vnp_TxnRef !== (p.single_order ? p.orderIds[0] + '-' + p.id : p.id)) return { ok: false, invalid: 'Invalid request' };
      if (Number(q.vnp_Amount) !== Math.round(p.amount * 100) || (q.vnp_CurrCode && q.vnp_CurrCode !== 'VND'))
        return { ok: false, invalid: 'Invalid amount' };
      if (!q.vnp_ResponseCode || !q.vnp_TransactionStatus) return { ok: false, invalid: 'Invalid request' };
      if (q.vnp_ResponseCode === '00' && q.vnp_TransactionStatus === '00' && !q.vnp_TransactionNo?.trim())
        return { ok: false, invalid: 'Invalid request' };
      const stamp = q.vnp_PayDate;
      const paidAt = stamp && /^\d{14}$/.test(stamp) ? new Date(stamp.replace(/(....)(..)(..)(..)(..)(..)/, '$1-$2-$3T$4:$5:$6+07:00')) : undefined;
      if (paidAt && !Number.isFinite(paidAt.getTime())) return { ok: false, invalid: 'Invalid request' };
      return q.vnp_ResponseCode === '00' && q.vnp_TransactionStatus === '00'
        ? { ok: true, ref: q.vnp_TransactionNo, paidAt }
        : { ok: false, reason: 'Payment was not completed' };
    });
  }
  async handleVnpayReturn(q: Query) {
    if (!(await this.vnpayService.verifyReturnUrl(q as any)).isVerified) return { isSuccess: false, message: 'Invalid signature', data: undefined };
    return this.vnp(q);
  }
  async handleVnpayIpn(q: Query): Promise<VnpayIpnResponse> {
    if (!(await this.vnpayService.verifyIpnCall(q as any)).isVerified) return { RspCode: '97', Message: 'Fail checksum' };
    const result = await this.vnp(q);
    if (
      result.message === 'Payment requires review' ||
      result.message === 'Verification pending' ||
      result.isSuccess ||
      result.message === 'Payment was not completed'
    )
      return { RspCode: '00', Message: 'Confirm Success' };
    if (result.message === 'Invalid amount') return { RspCode: '04', Message: 'Invalid amount' };
    if (result.message === 'Payment transaction not found') return { RspCode: '01', Message: 'Order not found' };
    if (result.message === 'Payment transaction is not pending') return { RspCode: '02', Message: 'Order already confirmed' };
    if (result.message === 'Payment transaction expired') return { RspCode: '99', Message: 'Payment expired' };
    return { RspCode: '99', Message: 'Invalid request' };
  }
  async listReviews() {
    return this.db.query(`SELECT a.*,a.id AS attempt_id,p.order_ids FROM payment_attempts a
     JOIN payment_transactions p ON p.id=a.payment_id WHERE a.review_status='REQUIRES_REVIEW' ORDER BY a.confirmed_at`);
  }

  async recordRefund(
    attemptId: string,
    dto: { status: 'REFUND_PENDING' | 'REFUND_FAILED' | 'REFUNDED'; amount: number; reason?: string; reference?: string },
  ) {
    return this.db.transaction(async (m) => {
      const [a] = await m.query('SELECT * FROM payment_attempts WHERE id=$1 FOR UPDATE', [attemptId]);
      if (!a) throw new NotFoundException('Attempt not found');
      if (a.status !== 'SUCCESS') throw new ConflictException('Only captured attempts can be refunded');
      if (
        !Number.isFinite(dto.amount) ||
        dto.amount <= 0 ||
        dto.amount > Number(a.amount) ||
        (a.review_status !== 'NONE' && dto.amount !== Number(a.amount))
      )
        throw new BadRequestException('Invalid refund amount');
      const repo = m.getRepository(PaymentRefund);
      const prior = await repo.findOneBy({ attemptId });
      if (prior && Number(prior.amount) !== dto.amount) throw new ConflictException('Refund amount differs');
      if (prior?.status === 'REFUNDED') {
        if (dto.status !== 'REFUNDED' || dto.reference !== prior.reference) throw new ConflictException('Refund already resolved');
        return prior;
      }
      if (dto.status === 'REFUNDED') {
        if (!dto.reference?.trim()) throw new BadRequestException('Refund reference required');
        await m.query(
          `UPDATE payment_attempts SET review_status='RESOLVED',resolved_at=now(),resolution=$2
         WHERE id=$1 AND review_status='REQUIRES_REVIEW'`,
          [attemptId, 'REFUNDED ' + dto.reference],
        );
      }
      return repo.save({
        ...prior,
        id: prior?.id ?? randomUUID(),
        attemptId,
        amount: String(dto.amount),
        status: dto.status,
        reference: dto.reference ?? prior?.reference ?? null,
        reason: dto.reason ?? prior?.reason ?? null,
        updatedAt: new Date(),
      });
    });
  }

  private async reconcile() {
    if (this.busy) return;
    this.busy = true;
    try {
      const stale = await this.db.query(`SELECT id FROM payment_transactions WHERE amount IS NULL AND status IN ('PENDING','FAILED')
       AND created_at<now()-interval '1 minute' ORDER BY updated_at LIMIT 20`);
      for (const row of stale) await this.recoverInitialization(row.id).catch(() => this.logger.warn('Retry initialization ' + row.id));
      // Stripe's native TTL can exceed the restaurant deadline. Close outstanding links explicitly.
      const open = await this.db.query(`SELECT a.id,a.gateway_transaction_no FROM payment_attempts a JOIN payment_transactions p ON p.id=a.payment_id
       WHERE a.provider='STRIPE' AND a.gateway_transaction_no IS NOT NULL AND a.confirmed_at IS NULL
       AND a.status IN ('PENDING','CANCELLED','EXPIRED') AND (p.status<>'PENDING' OR p.expires_at<=now())
       AND a.created_at>now()-interval '1 day' ORDER BY a.created_at LIMIT 20`);
      for (const row of open) {
        try {
          await this.closeStripe(row.gateway_transaction_no);
          await this.db.query(
            "UPDATE payment_attempts SET status='FAILED',failure_reason='Stripe session closed' WHERE id=$1 AND status IN ('EXPIRED','CANCELLED')",
            [row.id],
          );
        } catch {
          this.logger.warn('Stripe result pending ' + row.id);
        }
      }
      const due = await this.db.query(
        `SELECT id FROM payment_transactions WHERE status='PENDING' AND release_at<=now() AND amount IS NOT NULL LIMIT 50`,
      );
      for (const row of due)
        await this.db.transaction(async (m) => {
          const p = await this.lock(m, row.id);
          if (p.status !== 'PENDING') return;
          const [a] = await m.query('SELECT provider FROM payment_attempts WHERE payment_id=$1 LIMIT 1', [p.id]);
          if (a) await this.end(m, p, 'EXPIRED', a.provider);
        });
      const sent = await this.db.query(`SELECT id,aggregate_id FROM payment_outbox_events WHERE event_type<>'payment.payment.requires_review'
       AND status='published' AND checked_at IS NULL AND published_at<now()-interval '1 minute' ORDER BY published_at LIMIT 20`);
      for (const row of sent) {
        try {
          const result = await this.ordering('result', { id: row.aggregate_id });
          if (result.eventId === row.id) {
            await this.db.transaction(async (m) => {
              if (result.reason)
                await m.query(
                  `UPDATE payment_attempts SET review_status='REQUIRES_REVIEW',exception_type=$2
               WHERE id=(SELECT successful_attempt_id FROM payment_transactions WHERE id=$1) AND review_status='NONE'`,
                  [row.aggregate_id, result.reason],
                );
              await m.query('UPDATE payment_outbox_events SET checked_at=now() WHERE id=$1', [row.id]);
            });
          } else
            await this.db.query(
              `UPDATE payment_outbox_events SET status=CASE WHEN retry_count>=5 THEN 'parked' ELSE 'pending' END,
           retry_count=retry_count+1,available_at=now() WHERE id=$1 AND status='published' AND checked_at IS NULL`,
              [row.id],
            );
        } catch {
          this.logger.warn('Reconciliation pending ' + row.id);
        }
      }
    } catch (e) {
      this.logger.warn('Reconciliation: ' + (e as Error).message);
    } finally {
      this.busy = false;
    }
  }
}
