import { afterEach, describe, expect, it, vi } from "vitest";

import { createCustomerOrder, createCustomerPayment, listActiveTableOrders, releaseCheckout } from "./customer-api";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("customer API client", () => {
  it("explains a pending cancellation when customer payment is blocked", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      success: false,
      errorCode: "INVALID_ORDER_STATUS_TRANSITION",
      message: "Resolve the pending cancellation request before accepting payment",
    }, { status: 409 })));

    await expect(createCustomerPayment({
      tableCode: "TB23U6A8QK",
      trackingCodes: ["order-1"],
      provider: "STRIPE",
    })).rejects.toThrow(
      "Đơn hàng đang có yêu cầu hủy. Vui lòng liên hệ quầy thu ngân để được hỗ trợ.",
    );
  });

  it("preserves other checkout errors", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      success: false,
      errorCode: "INVALID_ORDER_STATUS_TRANSITION",
      message: "Order is not payable",
    }, { status: 409 })));

    await expect(createCustomerPayment({
      tableCode: "TB23U6A8QK",
      trackingCodes: ["order-1"],
      provider: "VNPAY",
    })).rejects.toThrow("Order is not payable");
  });

  it("requires release confirmation and sends the cancellation token only in the body", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api");
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ success: true, data: { released: false } }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { released: true } }));
    vi.stubGlobal("fetch", request);
    const token = "a".repeat(64);
    await expect(releaseCheckout("ref", token)).rejects.toThrow();
    await releaseCheckout("ref", token);
    expect(String(request.mock.calls[1]?.[0])).toBe("https://api.example.test/api/payments/customer/checkout/ref/change-method");
    expect(request.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ cancelToken: token }));
  });

  it("preserves the creation time when reopening table orders", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api");
    const createdAt = "2026-12-07T14:51:01.992Z";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      success: true,
      message: "Success",
      data: [{ trackingCode: "ODZ98576DZ", createdAt, status: "SERVED", totalAmount: "30000.00", orderItems: [] }],
    })));
    const [order] = await listActiveTableOrders("TB23U6A8QK");
    expect(order?.createdAt).toBe(createdAt);
  });

  it("places orders through the public backend API without an auth session", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          message: "Order placed successfully",
          data: {
            trackingCode: "track-123",
            createdAt: "2026-12-07T14:51:01.992Z",
            tableCode: "TB23U6A8QK",
            status: "NEW",
            totalAmount: "120000.00",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createCustomerOrder({
      tableCode: "TB23U6A8QK",
      items: [{ itemId: 1, quantity: 2 }],
    });

    expect(result).toEqual({
      trackingCode: "track-123",
      createdAt: "2026-12-07T14:51:01.992Z",
      tableCode: "TB23U6A8QK",
      status: "NEW",
      totalAmount: 120000,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const requestCall = fetchMock.mock.calls[0];
    if (!requestCall) throw new Error("Expected a customer API request.");
    const [url, request] = requestCall;
    expect(String(url)).toBe("https://api.example.test/api/orders");
    expect(request?.method).toBe("POST");
    expect(request?.credentials).toBe("omit");
    expect(new Headers(request?.headers).has("Authorization")).toBe(false);
    expect(JSON.parse(String(request?.body))).toEqual({
      tableCode: "TB23U6A8QK",
      items: [{ itemId: 1, quantity: 2 }],
    });
  });
});
