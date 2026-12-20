<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Image storage

The admin uploads menu images directly to an S3-compatible bucket using
presigned PUT URLs. For Cloudflare R2, configure `S3_ENDPOINT` with the account
S3 API endpoint, `S3_BUCKET`, R2 API credentials, `S3_REGION=auto`, and
`S3_PUBLIC_URL` with the bucket's public `r2.dev` domain. The public domain must
be enabled for the bucket. R2 uploads omit S3 ACL headers; configure bucket CORS
to allow the admin application's origin to send `PUT` requests with
`Content-Type`.

## Table QR join configuration

The backend generates table QR codes as PNG images and validates public table
codes through the join endpoint. Configure these values for each environment:

```env
PUBLIC_API_BASE_URL=http://localhost:3000/api
CUSTOMER_APP_URL=http://localhost:8080
```

`PUBLIC_API_BASE_URL` is the externally reachable backend URL including `/api`;
the generated QR opens `/tables/join/:miniUuid` beneath it. A valid join
redirects to `CUSTOMER_APP_URL` with the internal table UUID in the `tableId`
query parameter. Use deployed HTTPS URLs for production so customer devices can
reach both applications.

## Customer payments

The customer app lists online providers from `GET /api/payments/customer/methods`.
VNPay is available as before; Stripe is listed only when both Stripe server
secrets are configured. Customers can select one or more orders in `SERVED`
status and start payment through `POST /api/payments/customer/checkout`. The
backend recalculates the total, creates a payment transaction, and returns a
provider Checkout URL. Stripe uses a hosted Checkout Session in VND; its
success return is verified server-side through
`GET /api/payments/customer/stripe-return`, and payment state is also updated by
the signed `POST /api/payments/stripe/webhook` endpoint. Configure that endpoint
in Stripe to receive `checkout.session.completed`,
`checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`, and `checkout.session.expired` events.
Stripe Checkout sessions and VNPay payment URLs expire after 30 minutes. The
server's pending payment lock uses the corresponding gateway expiry. If a
checkout is abandoned, the orders can be paid by another method after the
session expires; until then, they remain reserved to prevent duplicate payment.
VNPay return parameters continue to be verified through
`GET /api/payments/customer/vnpay-return`; configure the VNPay merchant IPN URL
to `GET /api/payments/vnpay-ipn`. Cash is handled by the cashier and
is not recorded as an online customer payment.

The staff cashier uses authenticated `POST /api/payments/staff/checkout` for
VNPay or Stripe sessions covering one or more served orders. Configure
`ADMIN_APP_URL` to the admin frontend origin; Stripe returns to
`/cashier/payment-return` and canceled sessions are expired through the
authenticated staff endpoint. Set `VNPAY_RETURN_URL` to the admin
`/cashier/payment-return` URL for cashier-created VNPay sessions.

## Order cancellation workflow

Kitchen staff can request cancellation with a required reason through
`POST /api/orders/:id/cancellation-requests`. Cashier screens load pending
requests from `GET /api/orders/cancellation-requests/pending` and resolve them
through `POST /api/orders/:id/cancellation-requests/:requestId/decision`.
Rejections require a reason. Request and decision actor IDs/names and timestamps
are recorded in `order_cancellations`; request/decision events are broadcast
over Socket.IO. A final `order:cancelled` event notifies the kitchen with the
order, reason, handler, cancellation mode, and previous status. The kitchen
retains a cancellation card only when the order was `PREPARING`. Approval marks
the unpaid order `CANCEL`; direct cashier
cancellation is also audited. Paid orders cannot be cancelled, and pending
cancellation requests prevent payment until they are resolved.
The staff order-detail endpoint (`GET /api/orders/:id`) includes the effective
cancellation reason and requester/handler names. For legacy cancelled orders
without an audit record, it falls back to `orders.cancel_reason`; missing actor
names remain unavailable rather than being inferred.

The current account model has one shared `STAFF` role for both Kitchen and
Cashier. As a result, both staff screens use the same backend authorization for
requesting and resolving cancellations; the UI presents the intended workflow
but does not enforce separate Kitchen/Cashier permissions. Production database
deployments must create the `order_cancellations` table before deploying this
change.

Set `CUSTOMER_APP_URL` to the actual customer-app origin in each environment,
and set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the backend's
environment (never in frontend variables). Use Stripe test-mode credentials
for development and configure the webhook secret generated for the endpoint
URL. Do not copy credentials from the payment-service sample.

For production database deployments, add `STRIPE` to the existing PostgreSQL
enums before deploying; automatic TypeORM synchronization is intended for
development environments:

```sql
ALTER TYPE "payment_transactions_provider_enum" ADD VALUE IF NOT EXISTS 'STRIPE';
ALTER TYPE "orders_payment_method_enum" ADD VALUE IF NOT EXISTS 'STRIPE';
```

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
