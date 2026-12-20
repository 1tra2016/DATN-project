"use client";

import { useState, useCallback, useEffect } from "react";
import type { Order, OrderCancellationRequest } from "@/types/order";
import { orderService } from "@/services/order.service";
import {
  useOrderSocket,
  type OrderCancelledPayload,
} from "@/hooks/useOrderSocket";
import { OrderCard } from "./OrderCard";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

interface Props {
  initialOrders: Order[];
  token: string | null;
}

interface CancelledKitchenOrder {
  order: Order;
  cancellationMode: "DIRECT" | "REQUEST_APPROVED";
  cancelledByName: string | null;
}

export function KitchenBoard({ initialOrders, token }: Props) {
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [cancelledOrders, setCancelledOrders] = useState<
    CancelledKitchenOrder[]
  >([]);
  const [cancellationRequests, setCancellationRequests] = useState<
    OrderCancellationRequest[]
  >([]);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [requestingCancellation, setRequestingCancellation] = useState(false);

  useEffect(() => {
    let active = true;
    void orderService
      .getPendingOrderCancellationRequests(token)
      .then((requests) => {
        if (active) setCancellationRequests(requests);
      })
      .catch((error: unknown) => {
        console.error("Failed to load pending cancellation requests:", error);
        if (active) {
          toast.error("Không thể tải trạng thái yêu cầu hủy đơn.");
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleDone = async (id: number) => {
    await orderService.updateStatus(token, id, "SERVED");
    setOrders((prev) => prev.filter((o) => o.id !== id));
  };

  // Listen for real-time status updates via Socket.IO
  const handleStatusChanged = useCallback(
    async (data: { orderId: number; status: string }) => {
      if (data.status === "PREPARING") {
        try {
          const order = await orderService.getOrderById(token, data.orderId);
          setOrders((prev) => {
            if (prev.some((o) => o.id === order.id)) return prev;
            return [...prev, order];
          });
        } catch (err) {
          console.error("Failed to fetch updated kitchen order:", err);
        }
      } else if (data.status === "CANCEL") {
        return;
      } else {
        // Served and paid orders are no longer actionable in the kitchen.
        setOrders((prev) => prev.filter((o) => o.id !== data.orderId));
      }
    },
    [token],
  );

  const handleCancellationRequested = useCallback(
    (request: OrderCancellationRequest) => {
      setCancellationRequests((previous) =>
        previous.some((item) => item.id === request.id)
          ? previous
          : [...previous, request],
      );
    },
    [],
  );

  const handleOrderCancelled = useCallback(
    async (event: OrderCancelledPayload) => {
      if (event.previousStatus !== "PREPARING") return;

      let order = orders.find((item) => item.id === event.orderId);
      if (!order) {
        try {
          order = await orderService.getOrderById(token, event.orderId);
        } catch (error) {
          console.error("Failed to fetch cancelled kitchen order:", error);
          toast.error(
            `Đơn #${event.trackingCode} đã bị hủy nhưng không thể tải chi tiết.`,
          );
          return;
        }
      }

      const request = cancellationRequests.find(
        (item) => item.orderId === event.orderId,
      );
      const cancelledOrder: Order = {
        ...order,
        status: "CANCEL",
        cancelReason: event.reason,
        cancellationDetails: {
          reason: event.reason,
          requestedByName:
            event.cancellationMode === "DIRECT"
              ? event.cancelledByName
              : request?.requestedByName ??
                order.cancellationDetails?.requestedByName ??
                null,
          decidedByName: event.cancelledByName,
        },
      };

      setOrders((previous) =>
        previous.filter((item) => item.id !== event.orderId),
      );
      setCancelledOrders((previous) => [
        {
          order: cancelledOrder,
          cancellationMode: event.cancellationMode,
          cancelledByName: event.cancelledByName,
        },
        ...previous.filter((item) => item.order.id !== event.orderId),
      ]);
    },
    [cancellationRequests, orders, token],
  );

  const handleCancellationResolved = useCallback(
    (request: OrderCancellationRequest) => {
      setCancellationRequests((previous) =>
        previous.filter((item) => item.id !== request.id),
      );
      if (request.status === "REJECTED") {
        toast.error(
          `Yêu cầu hủy đơn #${request.trackingCode ?? request.orderId} bị từ chối`,
          { description: request.decisionReason ?? "Vui lòng tiếp tục xử lý đơn." },
        );
      }
    },
    [],
  );

  useOrderSocket({
    onStatusChanged: handleStatusChanged,
    onOrderCancelled: handleOrderCancelled,
    onCancellationRequested: handleCancellationRequested,
    onCancellationResolved: handleCancellationResolved,
  });

  const submitCancellationRequest = async () => {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (reason.length < 3) {
      toast.error("Vui lòng nhập lý do hủy (ít nhất 3 ký tự).");
      return;
    }

    setRequestingCancellation(true);
    try {
      const request = await orderService.requestOrderCancellation(
        token,
        cancelTarget.id,
        reason,
      );
      const requestWithOrder: OrderCancellationRequest = {
        ...request,
        orderId: cancelTarget.id,
        trackingCode: cancelTarget.trackingCode,
        tableName: cancelTarget.tableName,
      };
      setCancellationRequests((previous) =>
        previous.some((item) => item.id === request.id)
          ? previous
          : [...previous, requestWithOrder],
      );
      setCancelTarget(null);
      setCancelReason("");
      toast.success("Đã gửi yêu cầu hủy đến Thu ngân.");
    } catch (error) {
      console.error("Failed to submit order cancellation request:", error);
      toast.error("Gửi yêu cầu hủy thất bại. Vui lòng thử lại.");
    } finally {
      setRequestingCancellation(false);
    }
  };

  const visible = orders
    .filter((o) => o.status === "PREPARING")
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );

  const acknowledgeCancellation = (orderId: number) => {
    setCancelledOrders((previous) =>
      previous.filter((item) => item.order.id !== orderId),
    );
  };

  return (
    <div className="h-full min-h-0 overflow-y-auto custom-scrollbar">
      <div className="grid min-h-full auto-rows-[minmax(300px,auto)] grid-cols-1 gap-3 pb-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {visible.map((order) => (
          <OrderCard
            key={order.id}
            order={order}
            onDone={() => handleDone(order.id)}
            onRequestCancel={() => {
              setCancelTarget(order);
              setCancelReason("");
            }}
            cancellationPending={cancellationRequests.some(
              (request) =>
                request.orderId === order.id && request.status === "PENDING",
            )}
          />
        ))}
        {cancelledOrders.map((notice) => (
          <OrderCard
            key={`cancelled-${notice.order.id}`}
            order={notice.order}
            onDone={() => undefined}
            onRequestCancel={() => undefined}
            cancellationPending={false}
            cancellationNotice={{
              cancellationMode: notice.cancellationMode,
              cancelledByName: notice.cancelledByName,
            }}
            onAcknowledgeCancellation={() =>
              acknowledgeCancellation(notice.order.id)
            }
          />
        ))}
      </div>
      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open && !requestingCancellation) setCancelTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Yêu cầu hủy đơn</DialogTitle>
            <DialogDescription>
              Yêu cầu sẽ được gửi đến Thu ngân để duyệt. Đơn{" "}
              <strong>#{cancelTarget?.trackingCode}</strong> vẫn đang hoạt động
              cho đến khi được duyệt.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="kitchen-cancel-reason" className="font-medium">
              Lý do hủy <span className="text-destructive">*</span>
            </label>
            <Input
              id="kitchen-cancel-reason"
              maxLength={255}
              placeholder="Nhập lý do cần hủy đơn..."
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              disabled={requestingCancellation}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={requestingCancellation}
            >
              Đóng
            </Button>
            <Button
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void submitCancellationRequest()}
              disabled={requestingCancellation || cancelReason.trim().length < 3}
            >
              {requestingCancellation ? "Đang gửi..." : "Gửi yêu cầu hủy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
