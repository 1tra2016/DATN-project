import {
  createCustomerPaymentSchema,
  customerPaymentEnvelopeSchema,
  customerStripeReturnEnvelopeSchema,
  customerPaymentMethodsEnvelopeSchema,
  customerVnpayReturnEnvelopeSchema,
  createOrderEnvelopeSchema,
  customerActiveOrdersEnvelopeSchema,
  customerMenuPageEnvelopeSchema,
  customerTableEnvelopeSchema,
  type CreateCustomerPaymentRequestDto,
  type CreateOrderRequestDto,
  type CustomerMenuItemDto,
  type CustomerActiveOrderDto,
} from "./customer-api.dto.js";

type CustomerApiErrorCode =
  | "api_unavailable"
  | "api_request_failed"
  | "api_invalid_response";

export class CustomerApiError extends Error {
  constructor(
    message: string,
    readonly errorCode: CustomerApiErrorCode,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "CustomerApiError";
  }
}

const DEFAULT_API_BASE_URL = "http://localhost:3000/api";
const MENU_PAGE_SIZE = 100;
const MAX_MENU_PAGES = 20;

function getApiUrl(path: string): URL {
  const configuredBaseUrl = process.env.API_BASE_URL ?? DEFAULT_API_BASE_URL; // guard:allow-env-credential — non-secret public API host only
  let baseUrl: URL;

  try {
    baseUrl = new URL(
      configuredBaseUrl.endsWith("/")
        ? configuredBaseUrl
        : `${configuredBaseUrl}/`,
    );
  } catch {
    throw new CustomerApiError(
      "API_BASE_URL không phải là URL hợp lệ.",
      "api_request_failed",
      500,
    );
  }

  if (
    (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") ||
    baseUrl.username ||
    baseUrl.password
  ) {
    throw new CustomerApiError(
      "API_BASE_URL phải là HTTP/HTTPS và không chứa thông tin xác thực.",
      "api_request_failed",
      500,
    );
  }

  return new URL(path, baseUrl);
}

function responseMessage(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "message" in body) {
    const message = body.message;
    if (typeof message === "string" && message.trim())
      return message.slice(0, 300);
    if (Array.isArray(message)) {
      const messages = message.filter(
        (entry): entry is string => typeof entry === "string",
      );
      if (messages.length) return messages.join("; ").slice(0, 300);
    }
  }

  return `Backend trả về lỗi HTTP ${status}.`;
}

async function requestApi<T>(
  path: string,
  schema: {
    safeParse: (
      input: unknown,
    ) => { success: true; data: T } | { success: false };
  },
  init: RequestInit = {},
): Promise<T> {
  const url = getApiUrl(path);
  let response: Response;
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");

  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new CustomerApiError(
      timedOut
        ? "Backend không phản hồi kịp thời. Vui lòng thử lại."
        : "Không thể kết nối backend. Vui lòng kiểm tra API đang chạy.",
      "api_unavailable",
      timedOut ? 504 : 503,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new CustomerApiError(
      "Backend trả về dữ liệu không phải JSON hợp lệ.",
      "api_invalid_response",
      502,
    );
  }

  if (!response.ok) {
    throw new CustomerApiError(
      responseMessage(body, response.status),
      "api_request_failed",
      response.status >= 500 ? 502 : response.status,
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new CustomerApiError(
      "Dữ liệu backend không khớp với DTO của ứng dụng.",
      "api_invalid_response",
      502,
    );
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

export async function listCustomerMenu() {
  const firstPage = await getCustomerMenuPage(1);
  if (firstPage.data.totalPages > MAX_MENU_PAGES) {
    throw new CustomerApiError(
      `Thực đơn có quá nhiều trang để tải an toàn (tối đa ${MAX_MENU_PAGES}).`,
      "api_invalid_response",
      502,
    );
  }

  const remainingPages = await Promise.all(
    Array.from(
      { length: Math.max(0, firstPage.data.totalPages - 1) },
      (_, index) => getCustomerMenuPage(index + 2),
    ),
  );
  const items = [
    ...firstPage.data.items,
    ...remainingPages.flatMap((page) => page.data.items),
  ];

  return items.map((item: CustomerMenuItemDto) => ({
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    category: item.category?.name ?? "Khác",
    price: item.price,
    imagesUrl: item.imagesUrl ?? [],
    isRemain: item.isRemain,
  }));
}

export async function getCustomerTableByCode(
  tableCode: string,
) {
  const response = await requestApi(
    `tables/code/${encodeURIComponent(tableCode)}`,
    customerTableEnvelopeSchema,
  );
  return response.data;
}

export async function listActiveTableOrders(
  tableCode: string,
): Promise<CustomerActiveOrderDto[]> {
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
    throw new CustomerApiError(
      "Thông tin thanh toán không hợp lệ.",
      "api_request_failed",
      400,
    );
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

export async function verifyCustomerVnpayReturn(query: string) {
  const receivedParams = new URLSearchParams(query);
  const vnpayParams = new URLSearchParams();
  for (const [key, value] of receivedParams) {
    if (/^vnp_[A-Za-z0-9_]+$/.test(key)) vnpayParams.append(key, value);
  }

  if (!vnpayParams.has("vnp_SecureHash")) {
    throw new CustomerApiError(
      "Thông tin phản hồi thanh toán VNPay không đầy đủ.",
      "api_request_failed",
      400,
    );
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

export async function placeCustomerOrder(input: CreateOrderRequestDto) {
  const body = JSON.stringify(input);
  const response = await requestApi("orders", createOrderEnvelopeSchema, {
    method: "POST",
    body,
  });
  return response.data;
}
