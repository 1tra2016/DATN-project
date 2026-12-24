import { z } from "zod";
import {
  createCustomerPaymentSchema,
  createOrderEnvelopeSchema,
  createOrderRequestSchema,
  customerActiveOrdersEnvelopeSchema,
  customerMenuPageEnvelopeSchema,
  customerPaymentEnvelopeSchema,
  customerPaymentMethodsEnvelopeSchema,
  customerStripeReturnEnvelopeSchema,
  customerTableEnvelopeSchema,
  customerVnpayReturnEnvelopeSchema,
  menuItemSchema,
  type CreateCustomerPaymentRequestDto,
  type CreateOrderRequestDto,
  type CustomerMenuItemDto,
} from "../../server/lib/customer-api.dto.js";

type CustomerMenuItem = z.infer<typeof menuItemSchema>;

const MENU_PAGE_SIZE = 100;
const MAX_MENU_PAGES = 20;

function getApiUrl(path: string): URL {
  const configuredBaseUrl =
    import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api";
  let baseUrl: URL;

  try {
    baseUrl = new URL(
      configuredBaseUrl.endsWith("/")
        ? configuredBaseUrl
        : `${configuredBaseUrl}/`,
    );
  } catch {
    throw new Error("VITE_API_BASE_URL không phải là URL hợp lệ.");
  }

  if (
    (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") ||
    baseUrl.username ||
    baseUrl.password
  ) {
    throw new Error(
      "VITE_API_BASE_URL phải là HTTP/HTTPS và không chứa thông tin xác thực.",
    );
  }

  return new URL(path, baseUrl);
}

function getResponseMessage(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "message" in body) {
    const message = body.message;
    if (typeof message === "string" && message.trim()) {
      return message.slice(0, 300);
    }
    if (Array.isArray(message)) {
      const messages = message.filter(
        (entry): entry is string => typeof entry === "string",
      );
      if (messages.length) return messages.join("; ").slice(0, 300);
    }
  }

  return `Backend trả về lỗi HTTP ${status}.`;
}

async function requestApi<S extends z.ZodType>(
  path: string,
  schema: S,
  init: RequestInit = {},
): Promise<z.output<S>> {
  const url = getApiUrl(path);
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "omit",
      headers,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(
      timedOut
        ? "Backend không phản hồi kịp thời. Vui lòng thử lại."
        : "Không thể kết nối backend. Vui lòng kiểm tra API đang chạy.",
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Backend trả về dữ liệu không phải JSON hợp lệ.");
  }

  if (!response.ok) {
    const message = getResponseMessage(body, response.status);
    if (
      path === "payments/customer/checkout" &&
      response.status === 409 &&
      message === "Resolve the pending cancellation request before accepting payment"
    ) {
      throw new Error(
        "Đơn hàng đang có yêu cầu hủy. Vui lòng liên hệ quầy thu ngân để được hỗ trợ.",
      );
    }
    throw new Error(message);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new Error("Dữ liệu backend không khớp với DTO của ứng dụng.");
  }

  return parsed.data;
}

async function getCustomerMenuPage(page: number) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(MENU_PAGE_SIZE),
  });

  return requestApi(
    `customer/items?${query.toString()}`,
    customerMenuPageEnvelopeSchema,
  );
}

export async function listCustomerMenu(): Promise<CustomerMenuItem[]> {
  const firstPage = await getCustomerMenuPage(1);
  if (firstPage.data.totalPages > MAX_MENU_PAGES) {
    throw new Error(
      `Thực đơn có quá nhiều trang để tải an toàn (tối đa ${MAX_MENU_PAGES}).`,
    );
  }

  const remainingPages = await Promise.all(
    Array.from(
      { length: Math.max(0, firstPage.data.totalPages - 1) },
      (_, index) => getCustomerMenuPage(index + 2),
    ),
  );
  const items: CustomerMenuItemDto[] = [
    ...firstPage.data.items,
    ...remainingPages.flatMap((page) => page.data.items),
  ];

  return items.map((item) =>
    menuItemSchema.parse({
      id: item.id,
      name: item.name,
      description: item.description ?? "",
      category: item.category?.name ?? "Khác",
      price: item.price,
      imagesUrl: item.imagesUrl ?? [],
      isRemain: item.isRemain,
    }),
  );
}

export async function getCustomerTable(tableCode: string) {
  const response = await requestApi(
    `tables/code/${encodeURIComponent(tableCode)}`,
    customerTableEnvelopeSchema,
  );
  return response.data;
}

export async function listActiveTableOrders(tableCode: string) {
  const response = await requestApi(
    `customer/tables/${encodeURIComponent(tableCode)}/orders`,
    customerActiveOrdersEnvelopeSchema,
  );
  return response.data;
}

export async function listCustomerPaymentMethods() {
  const response = await requestApi(
    "payments/customer/methods",
    customerPaymentMethodsEnvelopeSchema,
  );
  return response.data;
}

export async function createCustomerPayment(
  input: CreateCustomerPaymentRequestDto,
) {
  const parsedInput = createCustomerPaymentSchema.safeParse(input);
  if (!parsedInput.success) {
    throw new Error("Thông tin thanh toán không hợp lệ.");
  }

  const response = await requestApi(
    "payments/customer/checkout",
    customerPaymentEnvelopeSchema,
    {
      method: "POST",
      body: JSON.stringify(parsedInput.data),
    },
  );
  return response.data;
}

export async function checkoutStatus(reference: string, cancelToken: string) {
  const response = await requestApi(
    `payments/customer/checkout/${encodeURIComponent(reference)}/status`,
    z.object({ success: z.literal(true), data: z.object({
      status: z.string(), expiresAt: z.string(), releaseAt: z.string(),
    }) }),
    { method: "POST", body: JSON.stringify({ cancelToken }) },
  );
  return response.data;
}

export async function releaseCheckout(reference: string, cancelToken: string, provider?: "VNPAY" | "STRIPE") {
  const response = await requestApi(
    `payments/customer/checkout/${encodeURIComponent(reference)}/change-method`,
    z.object({
      success: z.literal(true),
      data: z.union([
        z.object({ released: z.literal(true) }),
        z.object({ provider: z.enum(["VNPAY","STRIPE"]), reference: z.string(), paymentUrl: z.string().url(), cancelToken: z.string().regex(/^[a-f0-9]{64}$/) }),
      ]),
    }),
    { method: "POST", body: JSON.stringify(provider ? { cancelToken, provider } : { cancelToken }) },
  );
  return response.data;
}

export async function verifyCustomerVnpayReturn(query: string) {
  const receivedParams = new URLSearchParams(query);
  const vnpayParams = new URLSearchParams();
  for (const [key, value] of receivedParams) {
    if (/^vnp_[A-Za-z0-9_]+$/.test(key)) vnpayParams.append(key, value);
  }

  if (!vnpayParams.has("vnp_SecureHash")) {
    throw new Error("Thông tin phản hồi thanh toán VNPay không đầy đủ.");
  }

  const response = await requestApi(
    `payments/customer/vnpay-return?${vnpayParams.toString()}`,
    customerVnpayReturnEnvelopeSchema,
  );
  return response.data;
}

export async function verifyCustomerStripeReturn(sessionId: string) {
  const query = new URLSearchParams({ session_id: sessionId });
  const response = await requestApi(
    `payments/customer/stripe-return?${query.toString()}`,
    customerStripeReturnEnvelopeSchema,
  );
  return response.data;
}

export async function createCustomerOrder(input: CreateOrderRequestDto) {
  const parsedInput = createOrderRequestSchema.safeParse(input);
  if (!parsedInput.success) {
    throw new Error("Thông tin đơn hàng không hợp lệ.");
  }

  const response = await requestApi(
    "orders",
    createOrderEnvelopeSchema,
    {
      method: "POST",
      body: JSON.stringify(parsedInput.data),
    },
  );
  return response.data;
}
