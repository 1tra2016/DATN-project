import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

@Injectable()
export class StripePaymentService {
  private stripeClient?: Stripe;

  constructor(private readonly configService: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(
      this.configService.get<string>('stripe.secretKey') &&
        this.configService.get<string>('stripe.webhookSecret'),
    );
  }

  assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Stripe payments are not configured',
      );
    }
  }

  async createCheckoutSession(
    paymentId: string,
    tableId: string,
    tableCode: string,
    orderCount: number,
    amount: number,
    returnTarget: 'customer' | 'staff' = 'customer',
  ): Promise<Stripe.Checkout.Session> {
    this.assertConfigured();
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new BadRequestException('Stripe requires a positive whole VND amount');
    }

    const appUrl = new URL(
      this.configService.getOrThrow<string>(
        returnTarget === 'staff' ? 'adminAppUrl' : 'customerAppUrl',
      ),
    );
    const returnPage =
      returnTarget === 'staff'
        ? new URL('/cashier/payment-return', appUrl)
        : appUrl;
    const successUrl = returnPage;
    if (returnTarget === 'customer') {
      successUrl.searchParams.set('tableCode', tableCode);
    }
    successUrl.searchParams.set('paymentReturn', 'stripe');
    successUrl.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');

    const cancelUrl = new URL(returnPage);
    if (returnTarget === 'customer') {
      cancelUrl.searchParams.set('tableCode', tableCode);
    } else {
      cancelUrl.searchParams.set('paymentId', paymentId);
    }
    cancelUrl.searchParams.set('paymentReturn', 'stripe_cancel');

    const session = await this.getClient().checkout.sessions.create(
      {
        mode: 'payment',
        expires_at: Math.ceil(Date.now() / 1000) + 30 * 60,
        success_url: successUrl
          .toString()
          .replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'),
        cancel_url: cancelUrl.toString(),
        client_reference_id: paymentId,
        metadata: { paymentId, tableId },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'vnd',
              unit_amount: amount,
              product_data: {
                name: `Restaurant orders (${orderCount})`,
              },
            },
          },
        ],
      },
      { idempotencyKey: paymentId },
    );

    return session;
  }

  retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    this.assertConfigured();
    return this.getClient().checkout.sessions.retrieve(sessionId);
  }

  expireCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    this.assertConfigured();
    return this.getClient().checkout.sessions.expire(sessionId);
  }

  constructWebhookEvent(
    payload: Buffer | undefined,
    signature: string | undefined,
  ): Stripe.Event {
    this.assertConfigured();
    if (!payload || !signature) {
      throw new BadRequestException(
        'Stripe webhook payload or signature is missing',
      );
    }

    try {
      return this.getClient().webhooks.constructEvent(
        payload,
        signature,
        this.configService.getOrThrow<string>('stripe.webhookSecret'),
      );
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature or payload');
    }
  }

  private getClient(): Stripe {
    if (!this.stripeClient) {
      const secretKey = this.configService.get<string>('stripe.secretKey');
      if (!secretKey) {
        throw new ServiceUnavailableException(
          'Stripe payments are not configured',
        );
      }
      this.stripeClient = new Stripe(secretKey);
    }

    return this.stripeClient;
  }
}
