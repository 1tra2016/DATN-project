import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { z } from "zod";

const orderStatusEventSchema = z.object({
  trackingCode: z.string().min(1),
  status: z.enum(["NEW", "PREPARING", "SERVED", "PAID", "CANCEL"]),
});

export type OrderStatusEvent = z.infer<typeof orderStatusEventSchema>;
export type OrderRealtimeStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

function getOrdersNamespaceUrl(): string {
  const apiUrl = new URL(
    import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api",
  );
  if (
    (apiUrl.protocol !== "http:" && apiUrl.protocol !== "https:") ||
    apiUrl.username ||
    apiUrl.password
  ) {
    throw new Error(
      "VITE_API_BASE_URL must be an HTTP(S) URL without credentials.",
    );
  }

  return `${apiUrl.protocol}//${apiUrl.host}/orders`;
}

export function useOrderRealtime({
  enabled,
  tableCode,
  trackingCodes,
  onStatusChanged,
}: {
  enabled: boolean;
  tableCode: string;
  trackingCodes: string[];
  onStatusChanged: (event: OrderStatusEvent) => void;
}): OrderRealtimeStatus {
  const [status, setStatus] = useState<OrderRealtimeStatus>("disconnected");
  const socketRef = useRef<Socket | null>(null);
  const joinedTrackingCodes = useRef(new Set<string>());
  const lastStatuses = useRef(new Map<string, OrderStatusEvent["status"]>());
  const trackingCodesRef = useRef(trackingCodes);
  const onStatusChangedRef = useRef(onStatusChanged);
  const trackingCodesKey = [...new Set(trackingCodes)].sort().join("\u0000");
  trackingCodesRef.current = trackingCodes;
  onStatusChangedRef.current = onStatusChanged;

  useEffect(() => {
    if (!enabled || !tableCode) {
      setStatus("disconnected");
      return;
    }

    let socket: Socket;
    try {
      socket = io(getOrdersNamespaceUrl(), {
        autoConnect: false,
        reconnection: true,
      });
    } catch (error) {
      console.error(
        "Could not configure the order WebSocket connection.",
        error,
      );
      setStatus("error");
      return;
    }

    socketRef.current = socket;
    joinedTrackingCodes.current.clear();
    setStatus("connecting");

    const joinTrackingRooms = () => {
      for (const trackingCode of trackingCodesRef.current) {
        if (joinedTrackingCodes.current.has(trackingCode)) continue;
        socket.emit("join-order-tracking", { trackingCode });
        joinedTrackingCodes.current.add(trackingCode);
      }
    };

    socket.on("connect", () => {
      setStatus("connected");
      joinedTrackingCodes.current.clear();
      joinTrackingRooms();
    });
    socket.on("disconnect", () => {
      setStatus("connecting");
      joinedTrackingCodes.current.clear();
    });
    socket.on("connect_error", (error: Error) => {
      console.error("Order WebSocket connection failed.", error.message);
      setStatus("error");
    });
    socket.on("order:status-changed", (payload: unknown) => {
      const parsed = orderStatusEventSchema.safeParse(payload);
      if (!parsed.success) {
        console.warn("Ignoring an invalid order status WebSocket event.");
        return;
      }
      if (trackingCodesRef.current.includes(parsed.data.trackingCode)) {
        if (
          lastStatuses.current.get(parsed.data.trackingCode) ===
          parsed.data.status
        ) {
          return;
        }
        lastStatuses.current.set(
          parsed.data.trackingCode,
          parsed.data.status,
        );
        onStatusChangedRef.current(parsed.data);
      }
    });

    socket.connect();

    return () => {
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      joinedTrackingCodes.current.clear();
    };
  }, [enabled, tableCode]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!enabled || !socket?.connected) return;

    for (const trackingCode of trackingCodes) {
      if (joinedTrackingCodes.current.has(trackingCode)) continue;
      socket.emit("join-order-tracking", { trackingCode });
      joinedTrackingCodes.current.add(trackingCode);
    }
  }, [enabled, trackingCodesKey]);

  return status;
}
