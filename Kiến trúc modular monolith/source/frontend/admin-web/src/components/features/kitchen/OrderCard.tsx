"use client";

import { Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Order } from "@/types/order";

interface Props {
  order: Order;
  onDone: () => void;
  onRequestCancel: () => void;
  cancellationPending: boolean;
  cancellationNotice?: {
    cancellationMode: "DIRECT" | "REQUEST_APPROVED";
    cancelledByName: string | null;
  };
  onAcknowledgeCancellation?: () => void;
}

export function OrderCard({
  order,
  onDone,
  onRequestCancel,
  cancellationPending,
  cancellationNotice,
  onAcknowledgeCancellation,
}: Props) {
  const isCancellationNotice = cancellationNotice !== undefined;
  const receivedAt = new Date(order.createdAt);
  const receivedTime = Number.isNaN(receivedAt.getTime())
    ? "Không rõ"
    : new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(receivedAt);

  // Gộp món trùng tên + note, cộng số lượng
  const mergedItems = order.items.reduce<typeof order.items>((acc, item) => {
    const found = acc.find(
      (i) => i.name === item.name && (i.note ?? "") === (item.note ?? ""),
    );
    if (found) found.quantity += item.quantity;
    else acc.push({ ...item });
    return acc;
  }, []);

  return (
    <div
      className={`flex h-full flex-col overflow-hidden rounded-2xl border-2 shadow-sm ${
        isCancellationNotice
          ? "border-red-500 bg-red-50"
          : "border-border bg-background"
      }`}
    >
      <div
        className={`flex items-start justify-between gap-2 border-b p-4 ${
          isCancellationNotice
            ? "border-red-300 bg-red-100"
            : "border-border bg-status-preparing"
        }`}
      >
        <div className="min-w-0">
          <p className="text-2xl font-black tracking-wide text-zinc-900">
            {order.tableName}
          </p>
          <p
            className="mt-1 flex items-center gap-1 text-sm font-semibold text-zinc-700"
            title={
              Number.isNaN(receivedAt.getTime())
                ? undefined
                : receivedAt.toLocaleString("vi-VN")
            }
          >
            <Clock3 size={14} aria-hidden="true" />
            Nhận lúc {receivedTime}
          </p>
        </div>
        <span className="shrink-0 text-right text-sm font-bold text-zinc-700">
          {isCancellationNotice && (
            <span className="mb-1 block text-xs font-black uppercase text-red-800">
              Đã hủy
            </span>
          )}
          #{order.trackingCode}
        </span>
      </div>

      <div className="flex-1 flex flex-col p-4 min-h-0">
        {isCancellationNotice && cancellationNotice ? (
          <div className="mb-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-red-950">
            <p className="font-bold">
              {cancellationNotice.cancellationMode === "DIRECT"
                ? "Thu ngân đã hủy trực tiếp đơn này."
                : "Thu ngân đã duyệt yêu cầu hủy đơn này."}
            </p>
            <p className="mt-1">
              <span className="font-semibold">Lý do:</span>{" "}
              {order.cancellationDetails?.reason?.trim() ||
                order.cancelReason?.trim() ||
                "Không có lý do"}
            </p>
            <p className="mt-1">
              <span className="font-semibold">Người xử lý:</span>{" "}
              {cancellationNotice.cancelledByName || "Không lưu thông tin"}
            </p>
          </div>
        ) : cancellationPending ? (
          <p className="mb-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
            Đang chờ duyệt yêu cầu hủy
          </p>
        ) : null}
        <ul className="mb-4 min-h-0 flex-1 space-y-1.5 overflow-y-auto custom-scrollbar">
          {mergedItems.map((item, i) => (
            <li key={i} className="rounded-lg bg-white border border-zinc-200/80 px-3 py-2 text-lg">
              <span className="font-semibold text-kitchen-text-primary">
                {item.quantity} × {item.name}
              </span>
              {item.note && (
                <p className="mt-0.5 text-xs text-kitchen-text-secondary">
                  Ghi chú: {item.note}
                </p>
              )}
            </li>
          ))}
        </ul>

        <div className="flex gap-2">
          {isCancellationNotice ? (
            <Button
              className="h-12 flex-1 bg-red-700 text-base font-bold uppercase text-white hover:bg-red-800"
              onClick={onAcknowledgeCancellation}
            >
              {cancellationNotice?.cancellationMode === "DIRECT"
                ? "Đã hiểu"
                : "Xác nhận hủy"}
            </Button>
          ) : (
            <>
              <Button
                className="h-12 flex-1 bg-emerald-500 text-base font-bold uppercase text-white hover:bg-emerald-600"
                onClick={onDone}
              >
                Hoàn thành
              </Button>
              <Button
                variant="outline"
                className="h-12 border-red-300 font-semibold text-red-700 hover:bg-red-50 hover:text-red-800"
                onClick={onRequestCancel}
                disabled={cancellationPending}
              >
                {cancellationPending ? "Đã gửi yêu cầu" : "Yêu cầu hủy"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
