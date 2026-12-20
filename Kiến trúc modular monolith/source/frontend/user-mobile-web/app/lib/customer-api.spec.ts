import { afterEach, describe, expect, it, vi } from "vitest";

import { createCustomerOrder } from "./customer-api";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("customer API client", () => {
  it("places orders through the public backend API without an auth session", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          message: "Order placed successfully",
          data: {
            trackingCode: "track-123",
            tableId: "123e4567-e89b-12d3-a456-426614174000",
            status: "NEW",
            totalAmount: "120000.00",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createCustomerOrder({
      tableId: "123e4567-e89b-12d3-a456-426614174000",
      items: [{ itemId: 1, quantity: 2 }],
    });

    expect(result).toEqual({
      trackingCode: "track-123",
      tableId: "123e4567-e89b-12d3-a456-426614174000",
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
      tableId: "123e4567-e89b-12d3-a456-426614174000",
      items: [{ itemId: 1, quantity: 2 }],
    });
  });
});
