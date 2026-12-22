"use client";

import { OrderCreatedAt } from "../OrderCreatedAt";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toViError } from "@/lib/errors";
import type {
  Order,
  OrderCancellationRequest,
  OrderStatus,
} from "@/types/order";
import type { CashierPaymentOption } from "@/types/order";
import type { Table } from "@/types/table";
import { orderService } from "@/services/order.service";
import { useOrderSocket } from "@/hooks/useOrderSocket";
import { OrderColumn } from "./OrderColumn";
import { PaymentPanel } from "./PaymentPanel";
import { TablePanel } from "../cashier_table/TablePanel";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import type { OnlinePaymentProvider } from "@/services/order.service";

type Tab = "orders" | "tables";
type Method = CashierPaymentOption;

/** Data for the single-order payment panel in the orders tab. */
interface Bill {
  orderId: number;
  tableId: number;
  tableName: string;
  orders: Order[];
  total: number;
}

/** Data for the cancel confirmation dialog. */
interface CancelTarget {
  id: number;
  trackingCode: string;
  tableName: string;
}

// Column definitions for the Kanban board (NEW → PREPARING → SERVED)
const COLS = [
  {
    label: "MỚI",
    status: "NEW" as OrderStatus,
    bg: "bg-status-new border-status-new-foreground/20",
    countBg: "bg-status-new-dot",
    border: "border-status-new-dot",
  },
  {
    label: "ĐANG CHUẨN BỊ",
    status: "PREPARING" as OrderStatus,
    bg: "bg-status-preparing border-status-preparing-foreground/20",
    countBg: "bg-status-preparing-dot",
    border: "border-status-preparing-dot",
  },
  {
    label: "ĐÃ PHỤC VỤ",
    status: "SERVED" as OrderStatus,
    bg: "bg-status-paid border-status-paid-foreground/20",
    countBg: "bg-status-paid-dot",
    border: "border-status-paid-dot",
  },
];

interface Props {
  initialOrders: Order[];
  tables: Table[];
  token: string | null;
}

export function CashierBoard({ initialOrders, tables, token }: Props) {
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab = (rawTab === "tables" ? "tables" : "orders") as Tab;

  const [bill, setBill] = useState<Bill | null>(null);
  const [method, setMethod] = useState<Method>("CASH");
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [onlineProviders, setOnlineProviders] =
    useState<OnlinePaymentProvider[]>([]);

  const [redirectingPayment, setRedirectingPayment] = useState(false);

  // Cancel confirmation dialog state
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancellationRequests, setCancellationRequests] = useState<
    OrderCancellationRequest[]
  >([]);
  const [requestLoad, setRequestLoad] = useState<"loading" | "ready" | "error">("loading");
  const pendingOrderIds = useMemo(
    () => new Set(cancellationRequests.map((request) => request.orderId)),
    [cancellationRequests],
  );
  const paymentBlock = (orderId: number) => {
    if (pendingOrderIds.has(orderId)) return "Cần xử lý yêu cầu hủy đơn trước khi thanh toán.";
    if (requestLoad === "loading") return "Đang kiểm tra yêu cầu hủy…";
    if (requestLoad === "error") return "Không kiểm tra được yêu cầu hủy. Vui lòng tải lại trang.";
    return null;
  };
  const [recentCancellationIds, setRecentCancellationIds] = useState<number[]>(
    [],
  );
  const [decisionTarget, setDecisionTarget] =
    useState<OrderCancellationRequest | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [resolvingCancellationId, setResolvingCancellationId] = useState<
    number | null
  >(null);
  const cancellationPulseTimers = useRef(new Map<number, number>());
  const locallyResolvedRequestIds = useRef(new Set<number>());

  useEffect(
    () => () => {
      for (const timer of cancellationPulseTimers.current.values()) {
        window.clearTimeout(timer);
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    void orderService
      .getAvailableOnlinePaymentProviders(token)
      .then((providers) => {
        if (!cancelled) setOnlineProviders(providers);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error("Failed to load payment providers:", err);
          toast.error(
            toViError(err, "Không thể tải danh sách cổng thanh toán."),
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    let active = true;
    void orderService
      .getPendingOrderCancellationRequests(token)
      .then((requests) => {
        if (!active) return;
        setCancellationRequests(requests);
        setRequestLoad("ready");
      })
      .catch((err: unknown) => {
        console.error("Failed to load cancellation requests:", err);
        if (active) {
          setRequestLoad("error");
          toast.error("Không thể tải các yêu cầu hủy đơn đang chờ.");
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  // ──────────────────────────────────────────────────────────
  // WebSocket: realtime order updates
  // ──────────────────────────────────────────────────────────

  /**
   * When a new order arrives via WebSocket:
   * 1. Fetch the full order data from the backend (the WS event only has the order ID).
   * 2. Add it to the local state if it's not already there (avoid duplicates).
   */
  const handleNewOrder = useCallback(
    async (data: { orderId: number }) => {
      try {
        const order = await orderService.getOrderById(token, data.orderId);
        setOrders((prev) => {
          // Prevent duplicates: if the order already exists (e.g. we created it), skip
          if (prev.some((o) => o.id === order.id)) return prev;
          return [...prev, order];
        });
      } catch (err) {
        console.error("Failed to fetch new order:", err);
      }
    },
    [token],
  );

  /**
   * When an order status changes via WebSocket:
   * - If the new status is terminal (PAID or CANCEL), remove the order from the board.
   * - Otherwise, update the order's status in local state.
   */
  const handleStatusChanged = useCallback(
    (data: { orderId: number; status: string }) => {
      if (data.status === "PAID" || data.status === "CANCEL") {
        setBill((current) => current?.orderId === data.orderId ? null : current);
        setOrders((prev) => prev.filter((o) => o.id !== data.orderId));
      } else {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === data.orderId
              ? { ...o, status: data.status as OrderStatus }
              : o,
          ),
        );
      }
    },
    [],
  );

  const highlightCancellationRequest = useCallback((requestId: number) => {
    setRecentCancellationIds((previous) =>
      previous.includes(requestId) ? previous : [...previous, requestId],
    );
    const previousTimer = cancellationPulseTimers.current.get(requestId);
    if (previousTimer) window.clearTimeout(previousTimer);
    const timer = window.setTimeout(() => {
      setRecentCancellationIds((previous) =>
        previous.filter((id) => id !== requestId),
      );
      cancellationPulseTimers.current.delete(requestId);
    }, 3_000);
    cancellationPulseTimers.current.set(requestId, timer);
  }, []);

  const handleCancellationRequested = useCallback(
    (request: OrderCancellationRequest) => {
      setCancellationRequests((previous) =>
        previous.some((item) => item.id === request.id)
          ? previous
          : [request, ...previous],
      );
      setBill((current) => current?.orderId === request.orderId ? null : current);
      highlightCancellationRequest(request.id);
      toast.error(
        `Yêu cầu hủy đơn mới${request.trackingCode ? ` #${request.trackingCode}` : ""}`,
        {
          description: `${request.tableName ?? "Bàn"} · ${request.requestedByName}: ${request.reason}`,
        },
      );
    },
    [highlightCancellationRequest],
  );

  const handleCancellationResolved = useCallback(
    (request: OrderCancellationRequest) => {
      setCancellationRequests((previous) =>
        previous.filter((item) => item.id !== request.id),
      );
      if (locallyResolvedRequestIds.current.delete(request.id)) return;
      if (request.status === "APPROVED") {
        toast.success(
          `Đã duyệt hủy đơn #${request.trackingCode ?? request.orderId}`,
        );
      } else if (request.status === "REJECTED") {
        toast("Đã từ chối yêu cầu hủy đơn", {
          description: request.decisionReason ?? undefined,
        });
      }
    },
    [],
  );

  // Connect to WebSocket — the hook handles subscribe/unsubscribe
  useOrderSocket({
    onNewOrder: handleNewOrder,
    onStatusChanged: handleStatusChanged,
    onCancellationRequested: handleCancellationRequested,
    onCancellationResolved: handleCancellationResolved,
  });

  // ──────────────────────────────────────────────────────────
  // Order status transitions (Kanban board actions)
  // ──────────────────────────────────────────────────────────

  /**
   * Move an order to a new status.
   * 1. Call the backend API first (optimistic UI could fail otherwise).
   * 2. On success, update local state.
   * 3. For terminal statuses (PAID/CANCEL), remove the order from the board.
   */
  const move = async (id: number, status: OrderStatus) => {
    try {
      await orderService.updateStatus(token, id, status);
      setOrders((prev) =>
        ["PAID", "CANCEL"].includes(status)
          ? prev.filter((o) => o.id !== id)
          : prev.map((o) => (o.id === id ? { ...o, status } : o)),
      );
    } catch (err) {
      console.error(`Failed to update order #${id} to ${status}:`, err);
      alert("Cập nhật trạng thái thất bại, vui lòng thử lại.");
    }
  };

  // ──────────────────────────────────────────────────────────
  // Payment — orders tab (single order)
  // ──────────────────────────────────────────────────────────

  /**
   * Open the payment panel for a SINGLE order.
   *
   * FIX: Previously, this function took a `tableId` and paid ALL served orders
   * for that table. Now it takes an `orderId` and pays only that specific order.
   */
  const openBill = (orderId: number) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order || order.status !== "SERVED" || paymentBlock(orderId)) return;

    setBill({
      orderId: order.id,
      tableId: order.tableId,
      tableName: order.tableName,
      orders: [order], // Only this order, NOT all table orders
      total: order.totalAmount,
    });
    setMethod("CASH");
  };

  // ──────────────────────────────────────────────────────────
  // Payment — online gateways
  // ──────────────────────────────────────────────────────────

  /**
   * Create a payment session for the selected orders, then redirect to its
   * gateway. The backend validates order ownership and recalculates the total.
   */
  const createStaffPaymentUrl = useCallback(
    async (
      tableId: number,
      orderIds: number[],
      provider: OnlinePaymentProvider,
    ) => {
      const payment = await orderService.createStaffPayment(
        token,
        tableId,
        orderIds,
        provider,
      );
      return payment.paymentUrl;
    },
    [token],
  );

  const startOnlinePayment = useCallback(
    async (
      tableId: number,
      orderIds: number[],
      provider: OnlinePaymentProvider,
    ) => {
      if (redirectingPayment) return;
      setRedirectingPayment(true);
      try {
        const url = await createStaffPaymentUrl(tableId, orderIds, provider);
        window.location.href = url;
      } catch (err) {
        console.error(`Failed to start ${provider} payment:`, err);
        setRedirectingPayment(false);
        alert(toViError(err, "Không thể khởi tạo thanh toán chuyển khoản."));
      }
    },
    [createStaffPaymentUrl, redirectingPayment],
  );

  /**
   * Confirm payment for the single order shown in the payment panel.
   *
   * - CASH → mark PAID after cashier confirmation.
   * - VNPay/Stripe → create a payment session and redirect to the gateway.
   */
  const pay = async () => {
    if (!bill || paymentBlock(bill.orderId)) return;

    if (method !== "CASH") {
      await startOnlinePayment(bill.tableId, [bill.orderId], method);
      return;
    }

    try {
      await orderService.payOrders(token, bill.tableId, [bill.orderId], method);
      setOrders((prev) => prev.filter((o) => o.id !== bill.orderId));
      setBill(null);
      toast.success("Thanh toán đơn hàng thành công");
    } catch (err) {
      console.error("Payment failed:", err);
      toast.error(toViError(err, "Thanh toán thất bại, vui lòng thử lại."));
    }
  };

  // ──────────────────────────────────────────────────────────
  // Payment — tables tab (table-wide or multi-select)
  // ──────────────────────────────────────────────────────────

  const handlePayTable = async (tableId: number, paymentMethod: "CASH") => {
    try {
      await orderService.payTable(token, tableId, paymentMethod);
      setOrders((prev) => prev.filter((o) => o.tableId !== tableId));
      toast.success("Thanh toán toàn bộ bàn thành công");
    } catch (err) {
      console.error("Payment failed:", err);
      toast.error(toViError(err, "Thanh toán thất bại, vui lòng thử lại."));
    }
  };

  const handlePayOrders = async (
    tableId: number,
    orderIds: number[],
    paymentMethod: "CASH",
  ) => {
    try {
      await orderService.payOrders(token, tableId, orderIds, paymentMethod);
      setOrders((prev) => prev.filter((o) => !orderIds.includes(o.id)));
      toast.success("Thanh toán đơn hàng thành công");
    } catch (err) {
      console.error("Payment failed:", err);
      toast.error(toViError(err, "Thanh toán thất bại, vui lòng thử lại."));
    }
  };

  // ──────────────────────────────────────────────────────────
  // Cancel order — with confirmation dialog
  // ──────────────────────────────────────────────────────────

  /** Open the confirmation dialog (doesn't cancel yet). */
  const requestCancel = (id: number) => {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    setCancelTarget({
      id,
      trackingCode: order.trackingCode,
      tableName: order.tableName,
    });
    setCancelReason("");
  };

  /** User confirmed the cancel action. */
  const confirmCancel = async () => {
    if (!cancelTarget) return;
    const trimmedReason = cancelReason.trim();
    if (!trimmedReason) {
      alert("Vui lòng nhập lý do hủy đơn.");
      return;
    }
    setCancelling(true);
    try {
      await orderService.cancelOrder(token, cancelTarget.id, trimmedReason);
      setOrders((prev) => prev.filter((o) => o.id !== cancelTarget.id));
      setCancelTarget(null);
    } catch (err) {
      console.error("Cancel failed:", err);
      alert("Hủy đơn thất bại, vui lòng thử lại.");
    } finally {
      setCancelling(false);
    }
  };

  const resolveCancellationRequest = async (
    request: OrderCancellationRequest,
    decision: "APPROVE" | "REJECT",
  ) => {
    const reason = decisionReason.trim();
    if (decision === "REJECT" && reason.length < 3) {
      toast.error("Vui lòng nhập lý do từ chối (ít nhất 3 ký tự).");
      return;
    }

    setResolvingCancellationId(request.id);
    locallyResolvedRequestIds.current.add(request.id);
    try {
      await orderService.decideOrderCancellation(
        token,
        request.orderId,
        request.id,
        decision,
        decision === "REJECT" ? reason : undefined,
      );
      setCancellationRequests((previous) =>
        previous.filter((item) => item.id !== request.id),
      );
      setDecisionTarget(null);
      setDecisionReason("");
      if (decision === "APPROVE") {
        setOrders((previous) =>
          previous.filter((order) => order.id !== request.orderId),
        );
        toast.success(
          `Đã duyệt hủy đơn #${request.trackingCode ?? request.orderId}`,
        );
      } else {
        toast.success(
          `Đã từ chối yêu cầu hủy đơn #${request.trackingCode ?? request.orderId}`,
        );
      }
    } catch (error) {
      locallyResolvedRequestIds.current.delete(request.id);
      console.error("Failed to resolve cancellation request:", error);
      toast.error(toViError(error, "Không thể xử lý yêu cầu hủy đơn."));
    } finally {
      setResolvingCancellationId(null);
    }
  };

  // ──────────────────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────────────────

  /** Filter and sort orders by status (oldest first). */
  const sorted = (s: OrderStatus) =>
    orders
      .filter((o) => o.status === s)
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));

  const createdByOrder = new Map(orders.map((order) => [order.id, order.createdAt]));
  const sortedCancellationRequests = [...cancellationRequests].sort(
    (a, b) => +new Date(b.requestedAt) - +new Date(a.requestedAt),
  );

  // ──────────────────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────────────────

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {tab === "orders" && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          {sortedCancellationRequests.length > 0 && (
            <section className="max-h-56 shrink-0 overflow-y-auto rounded-xl border border-red-300 bg-red-50 p-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-red-900">
                  Yêu cầu hủy đơn đang chờ
                </h2>
                <span className="rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold text-white">
                  {sortedCancellationRequests.length}
                </span>
              </div>
              <div className="grid gap-2 xl:grid-cols-2">
                {sortedCancellationRequests.map((request) => (
                  <article
                    key={request.id}
                    className={cn(
                      "rounded-lg border-2 border-red-500 bg-white p-3 shadow-sm ring-1 ring-red-200",
                      recentCancellationIds.includes(request.id) &&
                        "animate-cancellation-request-pulse",
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-red-950">
                          {request.tableName ?? "Bàn"} · Đơn #
                          {request.trackingCode ?? request.orderId}
                        </p>
                        <OrderCreatedAt value={createdByOrder.get(request.orderId)} />
                        <p className="mt-1 text-sm text-slate-700">
                          {request.reason}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Gửi bởi {request.requestedByName} lúc{" "}
                          {new Date(request.requestedAt).toLocaleString("vi-VN")}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button
                          size="sm"
                          className="bg-red-700 text-white hover:bg-red-800"
                          disabled={resolvingCancellationId === request.id}
                          onClick={() =>
                            void resolveCancellationRequest(request, "APPROVE")
                          }
                        >
                          Duyệt hủy
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-slate-400 text-slate-800"
                          disabled={resolvingCancellationId === request.id}
                          onClick={() => {
                            setDecisionTarget(request);
                            setDecisionReason("");
                          }}
                        >
                          Từ chối
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <div
            className={cn(
              "grid min-h-0 flex-1 gap-3 overflow-hidden",
              bill ? "grid-cols-4" : "grid-cols-3",
            )}
          >
            {COLS.map((c) => (
              <OrderColumn
                key={c.status}
                {...c}
                orders={sorted(c.status)}
                paymentBlock={paymentBlock}
                onPrepare={
                  c.status === "NEW" ? (id) => move(id, "PREPARING") : undefined
                }
                onPay={
                  c.status === "SERVED"
                    ? (orderId) => openBill(orderId)
                    : undefined
                }
                onCancel={
                  c.status !== "PAID" ? (id) => requestCancel(id) : undefined
                }
              />
            ))}
            {bill && (
              <PaymentPanel
                tableName={bill.tableName}
                orders={bill.orders}
                total={bill.total}
                method={method}
                onMethod={setMethod}
                onlineProviders={onlineProviders}
                onConfirm={pay}
                onClose={() => setBill(null)}
                processing={redirectingPayment}
              />
            )}
          </div>
        </div>
      )}

      {tab === "tables" && (
        <TablePanel
          tables={tables}
          paymentBlock={paymentBlock}
          orders={orders}
          selectedTableId={selectedTableId}
          onSelectTable={setSelectedTableId}
          onPayTable={handlePayTable}
          onPayOrders={handlePayOrders}
          onOnlinePayment={createStaffPaymentUrl}
          onlineProviders={onlineProviders}
        />
      )}

      {/* ── Redirecting to a hosted payment gateway ── */}
      {redirectingPayment && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm">
          <Loader2 className="size-8 animate-spin text-zinc-700" />
          <p className="text-sm font-medium text-muted-foreground">
            Đang chuyển đến cổng thanh toán...
          </p>
        </div>
      )}

      {/* ── Cancel Order Confirmation Dialog ── */}
      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xác nhận hủy đơn</DialogTitle>
            <DialogDescription>
              Bạn có chắc muốn hủy đơn{" "}
              <strong>#{cancelTarget?.trackingCode}</strong> (
              {cancelTarget?.tableName})?
            </DialogDescription>
          </DialogHeader>
          <div className="my-3 space-y-2">
            <label
              htmlFor="cancel-reason"
              className="text-sm font-medium text-slate-700"
            >
              Lý do hủy <span className="text-destructive">*</span>
            </label>
            <Input
              id="cancel-reason"
              placeholder="Nhập lý do hủy đơn..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              disabled={cancelling}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={cancelling}
            >
              Không, giữ lại
            </Button>
            <Button
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmCancel}
              disabled={cancelling || !cancelReason.trim()}
            >
              {cancelling ? "Đang hủy..." : "Xác nhận hủy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={decisionTarget !== null}
        onOpenChange={(open) => {
          if (!open && resolvingCancellationId === null) {
            setDecisionTarget(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Từ chối yêu cầu hủy</DialogTitle>
            <DialogDescription>
              Đơn #{decisionTarget?.trackingCode ?? decisionTarget?.orderId} sẽ
              tiếp tục được xử lý. Nhập lý do để Bếp nắm được quyết định.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="cancellation-rejection-reason" className="font-medium">
              Lý do từ chối <span className="text-destructive">*</span>
            </label>
            <Input
              id="cancellation-rejection-reason"
              maxLength={255}
              placeholder="Nhập lý do từ chối..."
              value={decisionReason}
              onChange={(event) => setDecisionReason(event.target.value)}
              disabled={resolvingCancellationId !== null}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDecisionTarget(null)}
              disabled={resolvingCancellationId !== null}
            >
              Đóng
            </Button>
            <Button
              className="bg-slate-800 text-white hover:bg-slate-900"
              onClick={() => {
                if (decisionTarget) {
                  void resolveCancellationRequest(decisionTarget, "REJECT");
                }
              }}
              disabled={
                resolvingCancellationId !== null ||
                decisionReason.trim().length < 3
              }
            >
              {resolvingCancellationId !== null ? "Đang xử lý..." : "Xác nhận từ chối"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
