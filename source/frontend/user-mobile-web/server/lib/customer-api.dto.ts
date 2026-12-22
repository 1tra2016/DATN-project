import { z } from "zod";

const moneySchema = z
  .union([
    z.number().finite().nonnegative(),
    z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .transform(Number),
  ])
  .pipe(z.number().finite().nonnegative());

export const customerApiEnvelope = <T extends z.ZodType>(data: T) =>
  z.object({
    success: z.literal(true),
    message: z.string(),
    data,
  });

export const customerMenuItemDtoSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  price: moneySchema,
  description: z.string().nullable().optional(),
  imagesUrl: z.array(z.string().url()).nullable().optional(),
  isRemain: z.boolean(),
  category: z
    .object({ name: z.string().min(1) })
    .nullable()
    .optional(),
});

export const customerMenuPageEnvelopeSchema = customerApiEnvelope(
  z.object({
    items: z.array(customerMenuItemDtoSchema),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
);

export const menuItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string(),
  category: z.string().min(1),
  price: z.number().finite().nonnegative(),
  imagesUrl: z.array(z.string().url()),
  isRemain: z.boolean(),
});

export const customerTableDtoSchema = z.object({
  tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/),
  name: z.string().min(1),
  capacity: z.number().int().positive(),
  status: z.enum(["AVAILABLE", "CLOSED", "OCCUPIED"]),
});

export const customerTableEnvelopeSchema = customerApiEnvelope(
  customerTableDtoSchema,
);

export const customerActiveOrderDtoSchema = z.object({
  trackingCode: z.string().min(1),
  createdAt: z.string().optional(),
  status: z.enum(["NEW", "PREPARING", "SERVED"]),
  totalAmount: moneySchema,
  orderItems: z.array(
    z.object({
      itemId: z.number().int().positive(),
      name: z.string().min(1),
      quantity: z.number().int().positive(),
      priceAtOrder: moneySchema,
      note: z.string().nullable(),
    }),
  ),
});

export const customerActiveOrdersEnvelopeSchema = customerApiEnvelope(
  z.array(customerActiveOrderDtoSchema),
);

export const customerPaymentMethodSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
});

export const customerPaymentMethodsEnvelopeSchema = customerApiEnvelope(
  z.array(customerPaymentMethodSchema),
);

export const customerPaymentDtoSchema = z.object({
  cancelToken: z.string().regex(/^[a-f0-9]{64}$/),
  provider: z.string().min(1),
  reference: z.string().uuid(),
  amount: moneySchema,
  orderCount: z.number().int().positive(),
  paymentUrl: z.string().url(),
});

export const createCustomerPaymentSchema = z.object({
  tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/),
  trackingCodes: z.array(z.string().min(1).max(32)).min(1).max(20),
  provider: z.string().min(1),
});
export type CreateCustomerPaymentRequestDto = z.infer<
  typeof createCustomerPaymentSchema
>;

export const customerPaymentEnvelopeSchema = customerApiEnvelope(
  customerPaymentDtoSchema,
);

export const customerPaymentReturnDtoSchema = z.object({
  isSuccess: z.boolean(),
  message: z.string().optional(),
  data: z
    .object({
      tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/).optional(),
      orderCount: z.number().int().nonnegative().optional(),
      amount: moneySchema,
    })
    .optional(),
});

export const customerVnpayReturnDtoSchema = customerPaymentReturnDtoSchema;

export const customerVnpayReturnEnvelopeSchema = customerApiEnvelope(
  customerVnpayReturnDtoSchema,
);

export const customerStripeReturnEnvelopeSchema = customerApiEnvelope(
  customerPaymentReturnDtoSchema,
);

export const listActiveTableOrdersSchema = z.object({
  tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/).describe("Public code of the occupied table."),
});
export const getCustomerTableSchema = z.object({
  tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/).describe("Public code of the table returned by the join link."),
});

export const createOrderRequestSchema = z.object({
  tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/),
  items: z
    .array(
      z.object({
        itemId: z.number().int().positive(),
        quantity: z.number().int().min(1),
        note: z.string().max(255).optional(),
      }),
    )
    .min(1),
});
export type CreateOrderRequestDto = z.infer<typeof createOrderRequestSchema>;

export const createOrderEnvelopeSchema = customerApiEnvelope(
  z.object({
    trackingCode: z.string().min(1),
    createdAt: z.string().optional(),
    tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/),
    status: z.string().min(1),
    totalAmount: moneySchema,
  }),
);

export const createOrderResultSchema = z.object({
  trackingCode: z.string().min(1),
  createdAt: z.string().optional(),
  tableCode: z.string().regex(/^TB[23456789A-HJ-NP-Z]{8}$/),
  status: z.string().min(1),
  totalAmount: z.number().finite().nonnegative(),
});

export const customerActiveOrderSchema = customerActiveOrderDtoSchema;

export type CustomerMenuItemDto = z.infer<typeof customerMenuItemDtoSchema>;
export type CustomerTableDto = z.infer<typeof customerTableDtoSchema>;
export type CustomerActiveOrderDto = z.infer<
  typeof customerActiveOrderDtoSchema
>;
