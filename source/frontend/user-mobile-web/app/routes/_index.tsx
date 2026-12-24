import { io } from "socket.io-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconClock,
  IconCup,
  IconMapPin,
  IconMinus,
  IconPlus,
  IconReceipt,
  IconSearch,
  IconShoppingBag,
  IconSoup,
  IconSparkles,
  IconX,
} from "@tabler/icons-react";
import { useSearchParams } from "react-router";
import type { FormEvent } from "react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import {
  type OrderStatusEvent,
  useOrderRealtime,
} from "@/hooks/use-order-realtime";
import {
  createCustomerOrder,
  checkoutStatus,
  createCustomerPayment,
  releaseCheckout,
  getCustomerTable,
  listActiveTableOrders,
  listCustomerMenu,
  listCustomerPaymentMethods,
  verifyCustomerStripeReturn,
  verifyCustomerVnpayReturn,
} from "@/lib/customer-api";

export function meta() {
  return [
    { title: "Bếp Nhà — Đặt món tại bàn" },
    { name: "description", content: "Khám phá thực đơn và gọi món tại bàn." },
  ];
}

type MenuItem = {
  id: number;
  name: string;
  description: string;
  category: string;
  price: number;
  imagesUrl: string[];
  isRemain: boolean;
};
type CartLine = { item: MenuItem; quantity: number; note: string };
type TableStatus = "AVAILABLE" | "OCCUPIED" | "CLOSED";
const orderTime = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

function OrderCreatedAt({ value }: { value: string | undefined }) {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return (
    <time dateTime={value} className="mt-1 block text-xs font-normal text-[#765f54]">
      Đặt lúc {orderTime.format(new Date(value))}
    </time>
  );
}

type PlacedOrder = {
  createdAt: string | undefined;
  trackingCode: string;
  tableName: string;
  status: string;
  total: number;
  items: {
    itemId: number;
    quantity: number;
    note: string;
    name: string;
  }[];
};

const formatPrice = (value: number) =>
  `${new Intl.NumberFormat("vi-VN").format(value)}đ`;
const normalizeSearchText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLocaleLowerCase("vi-VN");
const foodColors = [
  "from-amber-100 to-orange-200",
  "from-lime-100 to-amber-100",
  "from-rose-100 to-orange-200",
  "from-orange-100 to-yellow-100",
];
const orderStatusLabels: Record<string, string> = {
  NEW: "Mới",
  PREPARING: "Đang chuẩn bị",
  SERVED: "Đã phục vụ",
  PAID: "Đã thanh toán",
  CANCEL: "Đã hủy",
};
const orderStatusClasses: Record<string, string> = {
  NEW: "bg-[#e9f1fb] text-[#315d90]",
  PREPARING: "bg-[#fff3d8] text-[#8a5a08]",
  SERVED: "bg-[#e7f3e8] text-[#356a43]",
  PAID: "bg-[#e3f2ef] text-[#28675d]",
  CANCEL: "bg-[#fff0eb] text-[#a13f2a]",
};

function getOrderStatusClass(status: string) {
  return (
    orderStatusClasses[status] ?? "bg-[#f8f1eb] text-[#775d50]"
  );
}

function getTableJoinUrl(normalizedCode: string): string {
  const configuredApiUrl =
    import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api";
  const apiUrl = new URL(configuredApiUrl);
  if (
    (apiUrl.protocol !== "http:" && apiUrl.protocol !== "https:") ||
    apiUrl.username ||
    apiUrl.password
  ) {
    throw new Error("VITE_API_BASE_URL must be an HTTP(S) URL without credentials.");
  }

  const baseUrl = apiUrl.toString().endsWith("/")
    ? apiUrl.toString()
    : `${apiUrl.toString()}/`;
  return new URL(
    `tables/join/${encodeURIComponent(normalizedCode)}`,
    baseUrl,
  ).toString();
}

export default function HomeRoute() {
  const menuQuery = useQuery({
    queryKey: ["customer-menu"],
    queryFn: listCustomerMenu,
  });
  const queryClient = useQueryClient();
  useEffect(() => {
    const origin = new URL(
      import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api",
      window.location.href,
    ).origin;
    const socket = io(origin, { path: "/socket.io/menu", transports: ["websocket"] });
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const filter = { queryKey: ["customer-menu"] };
        // Cancel any older snapshot, including the first load on a slow connection.
        await queryClient.cancelQueries(filter);
        await queryClient.invalidateQueries(filter);
      }, 80);
    };
    socket.on("connect", sync);
    socket.on("menu:item-availability-changed", sync);
    return () => {
      clearTimeout(timer);
      socket.disconnect();
    };
  }, [queryClient]);
  const createOrder = useMutation({ mutationFn: createCustomerOrder });
  const [searchParams] = useSearchParams();
  const joinedTableCode = searchParams.get("tableCode") ?? "";
  const tableLookupQuery = useQuery({
    queryKey: ["customer-table", joinedTableCode],
    queryFn: () =>
      getCustomerTable(
        joinedTableCode,
      ),
    enabled: Boolean(joinedTableCode),
  });
  const [menuSearch, setMenuSearch] = useState("");
  const deferredMenuSearch = useDeferredValue(menuSearch.trim());
  const menu = menuQuery.data ?? [];
  const categories = ["Tất cả", ...new Set(menu.map((item) => item.category))];
  const [screen, setScreen] = useState<
    "scan" | "menu" | "cart" | "tracking" | "orders" | "payment"
  >("scan");
  const paymentMethodsQuery = useQuery({
    queryKey: ["customer-payment-methods"],
    queryFn: listCustomerPaymentMethods,
    enabled: screen === "payment",
  });
  const createCustomerPaymentMutation = useMutation({
    mutationFn: createCustomerPayment,
  });
  const verifyCustomerVnpayReturnMutation = useMutation({
    mutationFn: ({ query }: { query: string }) =>
      verifyCustomerVnpayReturn(query),
  });
  const verifyCustomerStripeReturnMutation = useMutation({
    mutationFn: ({ sessionId }: { sessionId: string }) =>
      verifyCustomerStripeReturn(sessionId),
  });
  const [manualEntry, setManualEntry] = useState(false);
  const [enteredCode, setEnteredCode] = useState("");
  const [tableCode, setTableCode] = useState("");
  const [tableName, setTableName] = useState("");
  const [tableStatus, setTableStatus] = useState<TableStatus>("AVAILABLE");
  const [selectedTrackingCodes, setSelectedTrackingCodes] = useState<string[]>(
    [],
  );
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("");
  type SavedCheckout = {
    reference: string;
    expiresAt?: string;
    cancelToken: string;
    provider: string;
    codes: string[];
  };
  const [sessions, setSessions] = useState<SavedCheckout[]>([]);
  const [releasing, setReleasing] = useState(false);
  const storageKey = 'checkout:' + tableCode;
  useEffect(() => {
    if (!tableCode) return;
    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]');
      setSessions(Array.isArray(stored) ? stored.filter(s => Array.isArray(s?.codes)) : []);
    } catch { setSessions([]); }
  }, [storageKey, tableCode]);
  function rememberSessions(next: SavedCheckout[]) {
    setSessions(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { /* Staff can release the checkout if browser storage is disabled. */ }
  }
  useEffect(() => {
    if (!tableCode || !sessions.length) return;
    let disposed = false;
    const sync = async () => {
      const active = await Promise.all(sessions.map(async session => {
        try {
          const current = await checkoutStatus(session.reference, session.cancelToken);
          return current.status === "PENDING" ? { ...session, expiresAt: current.expiresAt } : null;
        } catch {
          return session; // A network error is not proof that a hold was released.
        }
      }));
      if (disposed) return;
      const next = active.filter((s): s is SavedCheckout => s !== null);
      if (JSON.stringify(next) !== JSON.stringify(sessions)) {
        rememberSessions(next);
        void queryClient.invalidateQueries({ queryKey: ["customer-active-table-orders", tableCode] });
      }
    };
    void sync();
    const timer = setInterval(sync, 15000);
    return () => { disposed = true; clearInterval(timer); };
  }, [sessions, storageKey, tableCode, queryClient]);

  const [paymentError, setPaymentError] = useState("");
  const [paymentReturnResult, setPaymentReturnResult] = useState<{
    isSuccess: boolean;
    message?: string;
  } | null>(null);
  const processedVnpayReturnRef = useRef("");
  const processedStripeReturnRef = useRef("");
  const paymentReturnQuery = searchParams.toString();
  const isVnpayReturn = searchParams.get("paymentReturn") === "vnpay";
  const isStripeReturn = searchParams.get("paymentReturn") === "stripe";
  const isStripeCancelReturn =
    searchParams.get("paymentReturn") === "stripe_cancel";
  const vnpayTransactionReference = searchParams.get("vnp_TxnRef") ?? "";
  const stripeSessionId = searchParams.get("session_id") ?? "";
  const activeOrdersQuery = useQuery({
    queryKey: ["customer-active-table-orders", tableCode],
    queryFn: () => listActiveTableOrders(tableCode),
    enabled:
      Boolean(tableCode) &&
      tableStatus === "OCCUPIED" &&
      (screen === "orders" || screen === "payment"),
  });
  const [activeCategory, setActiveCategory] = useState("Tất cả");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!joinedTableCode) return;
    if (tableLookupQuery.isError) {
      setError("Không thể xác thực mã bàn. Vui lòng kiểm tra mã và thử lại.");
      return;
    }

    const table = tableLookupQuery.data;
    if (!table) return;
    if (table.status === "CLOSED") {
      setError("Bàn hiện đang đóng và chưa thể nhận món.");
      return;
    }

    setTableCode(table.tableCode);
    setTableName(table.name);
    setTableStatus(table.status);
    setError("");
    setScreen("menu");
  }, [
    joinedTableCode,
    tableLookupQuery.data,
    tableLookupQuery.isError,
  ]);

  useEffect(() => {
    if (!isVnpayReturn || !paymentReturnQuery) return;

    const returnKey = vnpayTransactionReference || paymentReturnQuery;
    if (processedVnpayReturnRef.current === returnKey) return;
    processedVnpayReturnRef.current = returnKey;

    if (!vnpayTransactionReference) {
      setPaymentReturnResult({
        isSuccess: false,
        message: "Không tìm thấy mã giao dịch VNPay trong phản hồi.",
      });
      setScreen("orders");
      return;
    }

    setPaymentError("");
    void verifyCustomerVnpayReturnMutation
      .mutateAsync({ query: paymentReturnQuery })
      .then((result) => {
        setPaymentReturnResult({
          isSuccess: result.isSuccess,
          ...(result.message ? { message: result.message } : {}),
        });
        setScreen("orders");
      })
      .catch((returnError: unknown) => {
        setPaymentReturnResult({
          isSuccess: false,
          message:
            returnError instanceof Error
              ? returnError.message
              : "Không thể xác minh kết quả thanh toán.",
        });
        setScreen("orders");
      });
  }, [
    isVnpayReturn,
    paymentReturnQuery,
    verifyCustomerVnpayReturnMutation.mutateAsync,
    vnpayTransactionReference,
  ]);

  useEffect(() => {
    if (isStripeCancelReturn) {
      setPaymentReturnResult({
        isSuccess: false,
        message: "Bạn đã rời Stripe. Chọn lại các đơn để tiếp tục phiên thanh toán.",
      });
      setScreen("orders");
      return;
    }

    if (!isStripeReturn) return;
    if (!stripeSessionId) {
      setPaymentReturnResult({
        isSuccess: false,
        message: "Không tìm thấy mã phiên thanh toán Stripe.",
      });
      setScreen("orders");
      return;
    }

    if (processedStripeReturnRef.current === stripeSessionId) return;
    processedStripeReturnRef.current = stripeSessionId;

    void verifyCustomerStripeReturnMutation
      .mutateAsync({ sessionId: stripeSessionId })
      .then((result) => {
        setPaymentReturnResult({
          isSuccess: result.isSuccess,
          ...(result.message ? { message: result.message } : {}),
        });
        setScreen("orders");
      })
      .catch((returnError: unknown) => {
        setPaymentReturnResult({
          isSuccess: false,
          message:
            returnError instanceof Error
              ? returnError.message
              : "Không thể xác minh kết quả thanh toán Stripe.",
        });
        setScreen("orders");
      });
  }, [
    isStripeCancelReturn,
    isStripeReturn,
    stripeSessionId,
    verifyCustomerStripeReturnMutation.mutateAsync,
  ]);

  useEffect(() => {
    const payableCodes = new Set(
      (activeOrdersQuery.data ?? [])
        .filter((activeOrder) => activeOrder.status === "SERVED")
        .map((activeOrder) => activeOrder.trackingCode),
    );
    setSelectedTrackingCodes((current) =>
      current.filter((trackingCode) => payableCodes.has(trackingCode)),
    );
  }, [activeOrdersQuery.data]);

  const trackingCodes = [
    ...new Set([
      ...(activeOrdersQuery.data ?? []).map(
        (activeOrder) => activeOrder.trackingCode,
      ),
      ...(order ? [order.trackingCode] : []),
    ]),
  ];
  const payableOrders =
    activeOrdersQuery.data?.filter(
      (activeOrder) => activeOrder.status === "SERVED",
    ) ?? [];
  const selectedPayableOrders = payableOrders.filter((activeOrder) =>
    selectedTrackingCodes.includes(activeOrder.trackingCode),
  );
  const selectedPaymentTotal = selectedPayableOrders.reduce(
    (sum, activeOrder) => sum + activeOrder.totalAmount,
    0,
  );

  const handleOrderStatusChanged = useCallback(
    (event: OrderStatusEvent) => {
      setOrder((current) =>
        current?.trackingCode === event.trackingCode
          ? { ...current, status: event.status }
          : current,
      );
      const statusLabel = orderStatusLabels[event.status] ?? event.status;
      const description = `Đơn #${event.trackingCode}: ${statusLabel}`;
      if (event.status === "CANCEL") {
        toast.error("Đơn hàng đã bị hủy", { description });
      } else if (event.status === "PAID") {
        toast.success("Đơn hàng đã thanh toán", { description });
      } else {
        toast("Trạng thái đơn hàng đã thay đổi", { description });
      }
      if (screen === "orders" || screen === "payment")
        void activeOrdersQuery.refetch();
    },
    [activeOrdersQuery.refetch, screen],
  );
  const realtimeStatus = useOrderRealtime({
    enabled:
      Boolean(tableCode) &&
      tableStatus === "OCCUPIED" &&
      (screen === "tracking" || screen === "orders" || screen === "payment"),
    tableCode,
    trackingCodes,
    onStatusChanged: handleOrderStatusChanged,
  });
  const realtimeStatusMessage =
    realtimeStatus === "connected"
      ? "Đang cập nhật trạng thái trực tiếp"
      : realtimeStatus === "error"
        ? "Mất kết nối cập nhật trực tiếp. Thử lại khi mở danh sách đơn."
        : realtimeStatus === "connecting"
          ? "Đang kết nối cập nhật trực tiếp..."
          : "";

  const normalizedMenuSearch = normalizeSearchText(deferredMenuSearch);
  const filteredMenu = menu.filter(
    (item) =>
      (activeCategory === "Tất cả" || item.category === activeCategory) &&
      (!normalizedMenuSearch ||
        normalizeSearchText(
          `${item.name} ${item.description} ${item.category}`,
        ).includes(normalizedMenuSearch)),
  );
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const total = cart.reduce(
    (sum, line) => sum + line.item.price * line.quantity,
    0,
  );

  function addItem(item: MenuItem) {
    if (!item.isRemain) return;
    setCart((current) => {
      const found = current.find((line) => line.item.id === item.id);
      return found
        ? current.map((line) =>
            line.item.id === item.id
              ? { ...line, quantity: line.quantity + 1 }
              : line,
          )
        : [...current, { item, quantity: 1, note: "" }];
    });
  }

  function changeQuantity(id: number, delta: number) {
    setCart((current) =>
      current
        .map((line) =>
          line.item.id === id
            ? { ...line, quantity: line.quantity + delta }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );
  }

  async function placeOrder() {
    setError("");
    if (!tableCode) {
      setError("Vui lòng chọn bàn trước khi đặt món.");
      return;
    }

    try {
      const result = await createOrder.mutateAsync({
        tableCode,
        items: cart.map(({ item, quantity, note }) => ({
          itemId: item.id,
          quantity,
          note,
        })),
      });
      setOrder({
        trackingCode: result.trackingCode,
        createdAt: result.createdAt,
        tableName,
        status: result.status,
        total: result.totalAmount,
        items: cart.map(({ item, quantity, note }) => ({
          itemId: item.id,
          quantity,
          note,
          name: item.name,
        })),
      });
      setTableStatus("OCCUPIED");
      setCart([]);
      setScreen("tracking");
    } catch {
      setError(
        "Không thể gửi đơn. Vui lòng kiểm tra bàn và món đã chọn, rồi thử lại.",
      );
    }
  }

  function togglePaymentOrder(trackingCode: string) {
    setSelectedTrackingCodes((current) =>
      current.includes(trackingCode)
        ? current.filter((code) => code !== trackingCode)
        : [...current, trackingCode],
    );
    setPaymentError("");
  }

  const matchingSessions = sessions.filter(s =>
    selectedPayableOrders.some(order => s.codes.includes(order.trackingCode)),
  );

  function destinationFor(session: SavedCheckout) {
    const method = selectedPaymentMethod;
    if ((method === "VNPAY" || method === "STRIPE") &&
        selectedPayableOrders.length === session.codes.length &&
        selectedPayableOrders.every(o => session.codes.includes(o.trackingCode))) return method;
    return undefined;
  }

  async function changeMethod(session: SavedCheckout, cancel = false) {
    const destination = cancel ? undefined : destinationFor(session);
    if (releasing || !window.confirm(
      `${destination ? "Chuyển từ " + session.provider + " sang " + destination : "Hủy phiên " + session.provider} cho toàn bộ đơn ${session.codes.join(', ')}? Chỉ xác nhận nếu chưa bị trừ tiền. Đóng trang thanh toán cũ và không sử dụng lại liên kết đó.`,
    )) return;
    setReleasing(true);
    setPaymentError("");
    try {
      const result = await releaseCheckout(
        session.reference,
        session.cancelToken,
        destination,
      );
      if ("paymentUrl" in result) {
        rememberSessions([...sessions.filter(s => s.reference !== session.reference), {
          reference: result.reference, cancelToken: result.cancelToken,
          provider: result.provider, codes: session.codes,
        }]);
        window.location.assign(result.paymentUrl);
        return;
      }
      rememberSessions(sessions.filter(s => s.reference !== session.reference));
      await activeOrdersQuery.refetch();
      setPaymentReturnResult(null);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Chưa thể đổi phương thức. Vui lòng liên hệ thu ngân.");
      void activeOrdersQuery.refetch();
    } finally { setReleasing(false); }
  }

  async function startCustomerPayment() {
    setPaymentError("");
    if (!tableCode || selectedPayableOrders.length === 0) {
      setPaymentError("Vui lòng chọn ít nhất một đơn đã phục vụ.");
      return;
    }
    if (!selectedPaymentMethod || selectedPaymentMethod === "CASH_AT_COUNTER") {
      setPaymentError("Vui lòng chọn một cổng thanh toán trực tuyến.");
      return;
    }

    try {
      const payment = await createCustomerPaymentMutation.mutateAsync({
        tableCode,
        trackingCodes: selectedPayableOrders.map(
          (activeOrder) => activeOrder.trackingCode,
        ),
        provider: selectedPaymentMethod,
      });
      rememberSessions([...sessions, {
        reference: payment.reference, cancelToken: payment.cancelToken,
        provider: payment.provider, codes: selectedPayableOrders.map(o => o.trackingCode),
      }]);
      window.location.assign(payment.paymentUrl);
    } catch (paymentRequestError: unknown) {
      setPaymentError(
        paymentRequestError instanceof Error
          ? paymentRequestError.message
          : "Không thể khởi tạo giao dịch. Vui lòng thử lại.",
      );
    }
  }

  function joinByTableCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = enteredCode.trim().toUpperCase();
    if (!/^TB[23456789A-HJ-NP-Z]{8}$/.test(normalizedCode)) {
      setError("Mã bàn không đúng định dạng. Vui lòng kiểm tra và thử lại.");
      return;
    }

    try {
      window.location.assign(getTableJoinUrl(normalizedCode));
    } catch (joinError) {
      setError(
        joinError instanceof Error
          ? joinError.message
          : "Không thể mở đường dẫn gia nhập bàn.",
      );
    }
  }

  return (
    <main className="customer-app min-h-dvh w-full overflow-hidden bg-[#efe0d5] text-[#34251f]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[#faf8f5] shadow-2xl shadow-[#492717]/10">
        {screen === "scan" && (
          <section className="relative flex min-h-dvh flex-1 flex-col overflow-hidden bg-[#efe0d5] text-white">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_44%,rgba(255,255,255,0.12),transparent_58%)]" />
            <div className="relative z-10 pt-[18vh] text-center">
              <div className="flex items-center justify-center gap-2 text-[24px] font-bold leading-[34px] tracking-[0.25px]">
                <IconMapPin size={28} stroke={2.2} />
                <span>Chọn bàn để bắt đầu</span>
              </div>
              <p className="mt-2 px-6 text-[15px] leading-[21px] text-white/80">
                Quét mã QR tại bàn hoặc nhập mã bàn để xem thực đơn và đặt món.
              </p>
            </div>
            <div
              className="absolute inset-x-0 bottom-0 rounded-t-[32px] bg-white px-6 pb-8 pt-6 text-center"
              data-node-id="1:602"
            >
              <button
                onClick={() => {
                  setManualEntry(true);
                  setError("");
                }}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#9a442d] px-5 text-sm font-medium text-white shadow-md transition hover:bg-[#813721] active:scale-[0.99]"
              >
                <IconMapPin size={18} />
                <span>Nhập mã bàn</span>
              </button>
              <p className="mt-3 text-xs text-[#8d766b]">
                Mã bàn có trên mã QR do nhà hàng cung cấp.
              </p>
              {joinedTableCode && tableLookupQuery.isLoading && (
                <p className="mt-3 text-sm text-[#846e63]">Đang xác thực bàn…</p>
              )}
              {error && !manualEntry && (
                <p className="mt-3 text-sm text-[#a13f2a]" role="alert">{error}</p>
              )}
            </div>
          </section>
        )}

        {screen === "menu" && (
          <section className="flex min-h-dvh flex-col bg-[#faf8f5]">
            <header className="flex items-center gap-3 bg-[#9a442d] px-4 pb-4 pt-5 text-white">
              <button
                onClick={() => setScreen("scan")}
                className="rounded-full p-2 hover:bg-white/15"
                aria-label="Quay lại chọn bàn"
              >
                <IconArrowLeft size={22} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/75">
                  Bếp Nhà
                </p>
                <h1 className="text-lg font-bold">Thực đơn của quán</h1>
              </div>
              {tableStatus === "OCCUPIED" && (
                <button
                  onClick={() => setScreen("orders")}
                  className="flex items-center gap-1 rounded-full bg-white/15 p-2 text-xs font-semibold hover:bg-white/25"
                  aria-label="Xem các đơn chưa thanh toán"
                  title="Đơn đã gọi"
                >
                  <IconReceipt size={19} />
                  <span className="hidden sm:inline">Đơn đã gọi</span>
                </button>
              )}
              <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold">
                {tableName}
              </span>
            </header>
            <div className="px-5 pb-4 pt-5">
              <div className="mb-4 flex items-center gap-2 rounded-2xl bg-[#f1e6de] p-3 text-sm text-[#775d50]">
                <IconSparkles size={18} className="text-[#9a442d]" />
                <span>Món ngon được chuẩn bị tươi mỗi ngày</span>
              </div>
              <div className="relative mb-4">
                <IconSearch
                  size={18}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9a887e]"
                />
                <input
                  type="search"
                  value={menuSearch}
                  onChange={(event) => setMenuSearch(event.target.value)}
                  placeholder="Tìm món ăn"
                  aria-label="Tìm món ăn"
                  className="h-11 w-full rounded-xl border border-[#eadfd7] bg-white pl-10 pr-10 text-sm outline-none placeholder:text-[#b19d91] focus:border-[#9a442d] focus:ring-2 focus:ring-[#9a442d]/15"
                />
                {menuSearch && (
                  <button
                    type="button"
                    onClick={() => setMenuSearch("")}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[#846e63] hover:bg-[#f5ece6]"
                    aria-label="Xóa tìm kiếm"
                  >
                    <IconX size={16} />
                  </button>
                )}
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {categories.map((category) => (
                  <button
                    key={category}
                    onClick={() => setActiveCategory(category)}
                    className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${activeCategory === category ? "bg-[#9a442d] text-white" : "bg-white text-[#775d50] ring-1 ring-[#eadbd1] hover:bg-[#f6eee8]"}`}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-28">
              {menuQuery.isLoading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-28 animate-pulse rounded-2xl bg-[#efe7e0]"
                    />
                  ))}
                </div>
              ) : menuQuery.isError ? (
                <div className="rounded-2xl bg-white px-5 py-10 text-center text-sm text-[#846e63]">
                  Không thể tải thực đơn. Vui lòng thử lại.
                  <button
                    onClick={() => void menuQuery.refetch()}
                    className="mt-3 block w-full font-semibold text-[#9a442d]"
                  >
                    Thử lại
                  </button>
                </div>
              ) : (
                filteredMenu.map((item, index) => (
                  <article
                    key={item.id}
                    className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-[#eadfd7]"
                  >
                    <div
                      className={`relative flex h-[92px] w-[92px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${foodColors[index % foodColors.length]}`}
                    >
                      {/đồ uống|beverage|drink/i.test(item.category) ? (
                        <IconCup
                          size={35}
                          stroke={1.5}
                          className="text-[#9a442d]/70"
                        />
                      ) : (
                        <IconSoup
                          size={37}
                          stroke={1.5}
                          className="text-[#9a442d]/70"
                        />
                      )}
                      {item.imagesUrl[0] && (
                        <img
                          src={item.imagesUrl[0]}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover"
                          onError={(event) => {
                            event.currentTarget.hidden = true;
                          }}
                        />
                      )}
                      <span className="absolute -bottom-3 -right-2 h-12 w-12 rounded-full bg-white/25" />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-[15px] font-bold leading-5">
                            {item.name}
                          </h2>
                          {!item.isRemain && (
                            <span className="shrink-0 rounded-full bg-[#f8e6df] px-2 py-1 text-[10px] font-semibold text-[#a14b32]">
                              Hết món
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-[18px] text-[#846e63]">
                          {item.description}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="font-bold text-[#9a442d]">
                          {formatPrice(item.price)}
                        </span>
                        <button
                          disabled={!item.isRemain}
                          onClick={() => addItem(item)}
                          className="grid h-8 w-8 place-items-center rounded-full bg-[#f5e8df] text-[#9a442d] transition hover:bg-[#9a442d] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label={`Thêm ${item.name}`}
                        >
                          <IconPlus size={18} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
              {!menuQuery.isLoading &&
                !menuQuery.isError &&
                filteredMenu.length === 0 && (
                  <div className="rounded-2xl bg-white px-5 py-10 text-center text-sm text-[#846e63]">
                    {menu.length === 0
                      ? "Thực đơn đang được cập nhật."
                      : "Không tìm thấy món phù hợp."}
                  </div>
                )}
            </div>
            {cartCount > 0 && (
              <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[430px] border-t border-[#eadfd7] bg-white/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
                <button
                  onClick={() => setScreen("cart")}
                  className="flex w-full items-center justify-between rounded-xl bg-[#9a442d] px-4 py-3.5 text-white shadow-lg shadow-[#9a442d]/20 transition hover:bg-[#813721]"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <IconShoppingBag size={19} /> Giỏ hàng{" "}
                    <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
                      {cartCount}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-sm font-bold">
                    {formatPrice(total)} <IconChevronRight size={17} />
                  </span>
                </button>
              </div>
            )}
          </section>
        )}

        {screen === "cart" && (
          <section className="flex min-h-dvh flex-col bg-[#faf8f5]">
            <header className="flex items-center gap-3 border-b border-[#eee3dc] bg-white px-4 py-4">
              <button
                onClick={() => setScreen("menu")}
                className="rounded-full p-2 hover:bg-[#f5ece6]"
                aria-label="Quay lại thực đơn"
              >
                <IconArrowLeft size={22} />
              </button>
              <h1 className="flex-1 text-lg font-bold">Giỏ hàng</h1>
              <span className="rounded-full bg-[#f5e8df] px-3 py-1.5 text-xs font-semibold text-[#9a442d]">
                {tableName}
              </span>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {cart.map(({ item, quantity, note }) => (
                <article
                  key={item.id}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#eadfd7]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-bold">{item.name}</h2>
                      <p className="mt-1 text-sm font-semibold text-[#9a442d]">
                        {formatPrice(item.price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 rounded-full bg-[#f7eee8] p-1">
                      <button
                        onClick={() => changeQuantity(item.id, -1)}
                        className="grid h-7 w-7 place-items-center rounded-full bg-white text-[#9a442d]"
                        aria-label="Giảm số lượng"
                      >
                        <IconMinus size={15} />
                      </button>
                      <span className="min-w-4 text-center text-sm font-bold">
                        {quantity}
                      </span>
                      <button
                        onClick={() => changeQuantity(item.id, 1)}
                        className="grid h-7 w-7 place-items-center rounded-full bg-white text-[#9a442d]"
                        aria-label="Tăng số lượng"
                      >
                        <IconPlus size={15} />
                      </button>
                    </div>
                  </div>
                  <input
                    value={note}
                    onChange={(event) =>
                      setCart((current) =>
                        current.map((line) =>
                          line.item.id === item.id
                            ? { ...line, note: event.target.value }
                            : line,
                        ),
                      )
                    }
                    placeholder="Ghi chú món (ví dụ: ít đá)"
                    className="mt-3 w-full rounded-lg border border-[#eadfd7] bg-[#fffdfa] px-3 py-2.5 text-sm outline-none placeholder:text-[#b19d91] focus:border-[#9a442d]"
                  />
                </article>
              ))}
            </div>
            <div className="border-t border-[#eadfd7] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="mb-4 flex items-center justify-between text-sm text-[#775d50]">
                <span>Tạm tính</span>
                <strong className="text-lg text-[#34251f]">
                  {formatPrice(total)}
                </strong>
              </div>
              {error && (
                <p className="mb-3 rounded-lg bg-[#fff0eb] px-3 py-2 text-sm text-[#a13f2a]">
                  {error}
                </p>
              )}
              <button
                onClick={placeOrder}
                disabled={createOrder.isPending || cart.length === 0}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#9a442d] text-sm font-bold text-white shadow-md transition hover:bg-[#813721] disabled:opacity-60"
              >
                {createOrder.isPending ? (
                  "Đang gửi đơn..."
                ) : (
                  <>
                    Đặt món <IconChevronRight size={18} />
                  </>
                )}
              </button>
              <p className="mt-3 text-center text-xs text-[#9a887e]">
                Giá được xác nhận tại thời điểm đặt món
              </p>
            </div>
          </section>
        )}

        {screen === "orders" && (
          <section className="flex min-h-dvh flex-col bg-[#faf8f5]">
            <header className="flex items-center gap-3 border-b border-[#eee3dc] bg-white px-4 py-4">
              <button
                onClick={() => setScreen("menu")}
                className="rounded-full p-2 hover:bg-[#f5ece6]"
                aria-label="Quay lại thực đơn"
              >
                <IconArrowLeft size={22} />
              </button>
              <h1 className="min-w-0 flex-1 text-lg font-bold">
                Đơn chưa thanh toán
              </h1>
              <span className="rounded-full bg-[#f5e8df] px-3 py-1.5 text-xs font-semibold text-[#9a442d]">
                {tableName}
              </span>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 pb-8">
              {realtimeStatusMessage && (
                <p
                  role="status"
                  className={`rounded-lg px-3 py-2 text-center text-xs ${realtimeStatus === "error" ? "bg-[#fff0eb] text-[#a13f2a]" : "bg-[#f1e6de] text-[#775d50]"}`}
                >
                  {realtimeStatusMessage}
                </p>
              )}
              {paymentReturnResult && (
                <div
                  role={paymentReturnResult.isSuccess ? "status" : "alert"}
                  className={`rounded-xl px-4 py-3 text-sm ${paymentReturnResult.isSuccess ? "bg-[#e7f3e8] text-[#356a43]" : "bg-[#fff0eb] text-[#a13f2a]"}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold">
                      {paymentReturnResult.isSuccess
                        ? "Thanh toán thành công."
                        : "Thanh toán chưa hoàn tất."}
                      {paymentReturnResult.message
                        ? ` ${paymentReturnResult.message}`
                        : ""}
                    </p>
                    <button
                      onClick={() => setPaymentReturnResult(null)}
                      aria-label="Đóng thông báo kết quả thanh toán"
                    >
                      <IconX size={18} />
                    </button>
                  </div>
                </div>
              )}
              {verifyCustomerVnpayReturnMutation.isPending && (
                <p className="rounded-lg bg-[#f1e6de] px-3 py-2 text-center text-xs text-[#775d50]">
                  Đang xác minh kết quả thanh toán...
                </p>
              )}
              {verifyCustomerStripeReturnMutation.isPending && (
                <p className="rounded-lg bg-[#f1e6de] px-3 py-2 text-center text-xs text-[#775d50]">
                  Đang xác minh kết quả thanh toán...
                </p>
              )}
              {activeOrdersQuery.isLoading ? (
                <div className="space-y-3">
                  {[0, 1].map((item) => (
                    <div
                      key={item}
                      className="h-40 animate-pulse rounded-2xl bg-[#efe7e0]"
                    />
                  ))}
                </div>
              ) : activeOrdersQuery.isError ? (
                <div className="rounded-2xl bg-white px-5 py-10 text-center text-sm text-[#846e63]">
                  Không thể tải danh sách đơn của bàn.
                  <button
                    onClick={() => void activeOrdersQuery.refetch()}
                    className="mt-3 block w-full font-semibold text-[#9a442d]"
                  >
                    Thử lại
                  </button>
                </div>
              ) : activeOrdersQuery.data?.length ? (
                <>
                  {activeOrdersQuery.data.map((activeOrder) => (
                    <article
                      key={activeOrder.trackingCode}
                      className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#eadfd7]"
                    >
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          {activeOrder.status === "SERVED" && (
                            <input
                              type="checkbox"
                              checked={selectedTrackingCodes.includes(
                                activeOrder.trackingCode,
                              )}
                              onChange={() =>
                                togglePaymentOrder(activeOrder.trackingCode)
                              }
                              aria-label={`Chọn đơn ${activeOrder.trackingCode} để thanh toán`}
                              className="h-5 w-5 shrink-0 accent-[#9a442d]"
                            />
                          )}
                          <div className="min-w-0">
                            <h2 className="font-bold">Đơn #{activeOrder.trackingCode}</h2>
                            <OrderCreatedAt value={activeOrder.createdAt} />
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${getOrderStatusClass(activeOrder.status)}`}
                        >
                          {orderStatusLabels[activeOrder.status] ??
                            activeOrder.status}
                        </span>
                      </div>
                      <div className="divide-y divide-[#f2e9e3]">
                        {activeOrder.orderItems.map((item, index) => (
                          <div
                            key={`${activeOrder.trackingCode}-${item.itemId}-${index}`}
                            className="flex items-start justify-between gap-3 py-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium">
                                {item.name}{" "}
                                <span className="text-[#9a887e]">
                                  × {item.quantity}
                                </span>
                              </p>
                              {item.note && (
                                <p className="mt-1 text-xs text-[#846e63]">
                                  Ghi chú: {item.note}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 text-sm text-[#775d50]">
                              {formatPrice(item.priceAtOrder * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-1 flex justify-between border-t border-[#eadfd7] pt-3 text-sm">
                        <span className="text-[#775d50]">Tổng đơn</span>
                        <strong className="text-[#9a442d]">
                          {formatPrice(activeOrder.totalAmount)}
                        </strong>
                      </div>
                      {activeOrder.status !== "SERVED" && (
                        <p className="mt-2 text-xs text-[#846e63]">
                          Có thể thanh toán trực tuyến sau khi món được phục vụ.
                        </p>
                      )}
                    </article>
                  ))}
                  <div className="flex justify-between rounded-xl bg-[#f1e6de] px-4 py-3 text-sm">
                    <span className="font-medium text-[#775d50]">
                      Tổng chưa thanh toán
                    </span>
                    <strong className="text-[#9a442d]">
                      {formatPrice(
                        activeOrdersQuery.data.reduce(
                          (sum, activeOrder) => sum + activeOrder.totalAmount,
                          0,
                        ),
                      )}
                    </strong>
                  </div>
                </>
              ) : (
                <div className="rounded-2xl bg-white px-5 py-10 text-center text-sm text-[#846e63]">
                  Bàn này chưa có đơn nào chưa thanh toán.
                </div>
              )}
              {paymentError && (
                <p
                  className="rounded-lg bg-[#fff0eb] px-3 py-2 text-sm text-[#a13f2a]"
                  role="alert"
                >
                  {paymentError}
                </p>
              )}
            </div>
            <div className="border-t border-[#eadfd7] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {activeOrdersQuery.data?.length ? (
                <>
                  {selectedPayableOrders.length > 0 && (
                    <div className="mb-3 flex items-center justify-between text-sm">
                      <span className="text-[#775d50]">
                        {selectedPayableOrders.length} đơn đã chọn
                      </span>
                      <strong className="text-[#9a442d]">
                        {formatPrice(selectedPaymentTotal)}
                      </strong>
                    </div>
                  )}
                  <button
                    onClick={() => {
                      setPaymentError("");
                      setScreen("payment");
                    }}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#9a442d] font-bold text-white transition hover:bg-[#813721]"
                  >
                    Chọn phương thức thanh toán <IconChevronRight size={18} />
                  </button>
                  <button
                    onClick={() => setScreen("menu")}
                    className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl font-semibold text-[#9a442d] transition hover:bg-[#f8f1eb]"
                  >
                    Gọi thêm món <IconPlus size={17} />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setScreen("menu")}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#9a442d] font-bold text-white transition hover:bg-[#813721]"
                >
                  Gọi thêm món <IconPlus size={18} />
                </button>
              )}
            </div>
          </section>
        )}

        {screen === "payment" && (
          <section className="flex min-h-dvh flex-col bg-[#faf8f5]">
            <header className="flex items-center gap-3 border-b border-[#eee3dc] bg-white px-4 py-4">
              <button
                onClick={() => setScreen("orders")}
                className="rounded-full p-2 hover:bg-[#f5ece6]"
                aria-label="Quay lại danh sách đơn"
              >
                <IconArrowLeft size={22} />
              </button>
              <div className="min-w-0 flex-1">
                <h1 className="text-lg font-bold">Thanh toán</h1>
                <p className="text-xs text-[#846e63]">{tableName}</p>
              </div>
              <IconReceipt size={22} className="text-[#9a442d]" />
            </header>

            <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-8">
              <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#eadfd7]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold">Đơn hàng đã chọn</h2>
                    <p className="mt-1 text-xs text-[#846e63]">
                      Chỉ các đơn đã phục vụ mới đủ điều kiện thanh toán trực tuyến.
                    </p>
                  </div>
                  <button
                    onClick={() => setScreen("orders")}
                    className="shrink-0 text-xs font-semibold text-[#9a442d]"
                  >
                    Sửa lựa chọn
                  </button>
                </div>
                {selectedPayableOrders.length > 0 ? (
                  <div className="mt-3 divide-y divide-[#f2e9e3]">
                    {selectedPayableOrders.map((activeOrder) => (
                      <div
                        key={activeOrder.trackingCode}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <span className="font-medium">
                          Đơn #{activeOrder.trackingCode}
                          <OrderCreatedAt value={activeOrder.createdAt} />
                        </span>
                        <strong className="text-[#9a442d]">
                          {formatPrice(activeOrder.totalAmount)}
                        </strong>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-3 text-sm">
                      <span className="font-semibold">Tổng thanh toán</span>
                      <strong className="text-base text-[#9a442d]">
                        {formatPrice(selectedPaymentTotal)}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl bg-[#f8f1eb] px-3 py-3 text-sm text-[#775d50]">
                    Chưa chọn đơn nào. Quay lại danh sách để chọn một hoặc nhiều
                    đơn đã phục vụ nếu muốn thanh toán trực tuyến.
                  </p>
                )}
              </section>

              <section>
                <h2 className="mb-3 px-1 text-sm font-bold uppercase tracking-wide text-[#775d50]">
                  Chọn phương thức
                </h2>
                <div className="space-y-3">
                  {paymentMethodsQuery.isLoading ? (
                    <div className="h-20 animate-pulse rounded-2xl bg-[#efe7e0]" />
                  ) : paymentMethodsQuery.isError ? (
                    <div className="rounded-2xl bg-white p-4 text-sm text-[#846e63] ring-1 ring-[#eadfd7]">
                      Không thể tải phương thức thanh toán trực tuyến.
                      <button
                        onClick={() => void paymentMethodsQuery.refetch()}
                        className="mt-2 block font-semibold text-[#9a442d]"
                      >
                        Thử tải lại
                      </button>
                    </div>
                  ) : (
                    (paymentMethodsQuery.data ?? []).map((method) => (
                      <label
                        key={method.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 transition ${selectedPaymentMethod === method.id ? "ring-2 ring-[#9a442d]" : "ring-[#eadfd7]"}`}
                      >
                        <input
                          type="radio"
                          name="customer-payment-method"
                          value={method.id}
                          checked={selectedPaymentMethod === method.id}
                          onChange={() => {
                            setSelectedPaymentMethod(method.id);
                            setPaymentError("");
                          }}
                          className="mt-1 h-4 w-4 accent-[#9a442d]"
                        />
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f7e9df] text-[#9a442d]">
                          <IconReceipt size={21} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">{method.name}</span>
                          <span className="mt-1 block text-sm text-[#846e63]">
                            {method.description}
                          </span>
                        </span>
                      </label>
                    ))
                  )}

                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 transition ${selectedPaymentMethod === "CASH_AT_COUNTER" ? "ring-2 ring-[#9a442d]" : "ring-[#eadfd7]"}`}
                  >
                    <input
                      type="radio"
                      name="customer-payment-method"
                      value="CASH_AT_COUNTER"
                      checked={selectedPaymentMethod === "CASH_AT_COUNTER"}
                      onChange={() => {
                        setSelectedPaymentMethod("CASH_AT_COUNTER");
                        setPaymentError("");
                      }}
                      className="mt-1 h-4 w-4 accent-[#9a442d]"
                    />
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f1e6de] text-[#775d50]">
                      <IconMapPin size={21} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">Tiền mặt tại quầy</span>
                      <span className="mt-1 block text-sm text-[#846e63]">
                        Thanh toán trực tiếp với thu ngân; lựa chọn này không
                        tạo giao dịch trực tuyến.
                      </span>
                    </span>
                  </label>
                </div>
              </section>

              {selectedPaymentMethod === "CASH_AT_COUNTER" && (
                <div className="rounded-2xl border border-[#eadbd1] bg-[#f8f1eb] p-4">
                  <h3 className="font-bold text-[#775d50]">
                    Hướng dẫn thanh toán tiền mặt
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[#775d50]">
                    Vui lòng đến quầy thu ngân, cung cấp tên bàn và mã các đơn
                    cần thanh toán. Thu ngân sẽ kiểm tra hóa đơn, nhận tiền và
                    xác nhận trạng thái thanh toán tại hệ thống. Màn hình này
                    không tự đánh dấu đơn là đã thanh toán.
                  </p>
                </div>
              )}

              {paymentError && (
                <p
                  className="rounded-lg bg-[#fff0eb] px-3 py-2 text-sm text-[#a13f2a]"
                  role="alert"
                >
                  {paymentError}
                </p>
              )}
            </div>

            <div className="border-t border-[#eadfd7] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {matchingSessions.length > 0 ? (
                <div className="space-y-2" aria-live="polite">
                  <p className="text-sm">Kiểm tra phiên cũ trước khi thanh toán lại. Nếu đã bị trừ tiền, hãy liên hệ thu ngân.</p>
                  {matchingSessions.map(session => (
                    <div key={session.reference} className="space-y-2">
                      {session.expiresAt && Date.parse(session.expiresAt) <= Date.now() ?
                        <p>Đã hết thời gian thanh toán. Đang chờ xác nhận từ cổng.</p> :
                        <>
                          {destinationFor(session) && (
                            <button disabled={releasing} onClick={() => void changeMethod(session)}
                              className="w-full rounded-xl bg-[#9a442d] p-3 font-bold text-white disabled:opacity-50">
                              Tiếp tục với {destinationFor(session)} · {session.codes.join(", ")}
                            </button>
                          )}
                          <button disabled={releasing} onClick={() => void changeMethod(session, true)}
                            className="w-full rounded-xl border p-3 disabled:opacity-50">
                            Hủy phiên · {session.codes.join(", ")}
                          </button>
                        </>}
                    </div>
                  ))}
                </div>
              ) : selectedPaymentMethod === "CASH_AT_COUNTER" ? (
                <button
                  onClick={() => setScreen("orders")}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#9a442d] font-bold text-white transition hover:bg-[#813721]"
                >
                  Đã hiểu, đến quầy thu ngân
                </button>
              ) : (
                <button
                  onClick={startCustomerPayment}
                  disabled={
                    createCustomerPaymentMutation.isPending ||
                    !selectedPaymentMethod ||
                    selectedPayableOrders.length === 0
                  }
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#9a442d] font-bold text-white transition hover:bg-[#813721] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {createCustomerPaymentMutation.isPending
                    ? "Đang kết nối cổng thanh toán..."
                    : `Thanh toán ${formatPrice(selectedPaymentTotal)}`}
                  {!createCustomerPaymentMutation.isPending && (
                    <IconChevronRight size={18} />
                  )}
                </button>
              )}
              {selectedPaymentMethod !== "CASH_AT_COUNTER" && (
                <p className="mt-2 text-center text-xs text-[#9a887e]">
                  Bạn sẽ được chuyển đến trang thanh toán của nhà cung cấp.
                </p>
              )}
            </div>
          </section>
        )}

        {screen === "tracking" && order && (
          <section className="flex min-h-dvh flex-col bg-[#faf8f5]">
            <header className="flex items-center gap-3 bg-[#9a442d] px-4 py-4 text-white">
              <button
                onClick={() => setScreen("menu")}
                className="rounded-full p-2 hover:bg-white/15"
                aria-label="Quay lại thực đơn"
              >
                <IconArrowLeft size={22} />
              </button>
              <h1 className="flex-1 text-lg font-bold">Đơn hàng của bạn</h1>
              <IconReceipt size={22} />
            </header>
            <div className="flex-1 overflow-y-auto p-5">
              <div className="rounded-3xl bg-white p-5 text-center shadow-sm ring-1 ring-[#eadfd7]">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#f7e9df] text-[#9a442d]">
                  <IconCheck size={30} stroke={2.4} />
                </div>
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#9a442d]">
                  Đặt món thành công
                </p>
                <h2 className="mt-1 text-2xl font-bold">Bếp đã nhận đơn</h2>
                <p className="mt-2 text-sm text-[#846e63]">
                  Mã theo dõi #{order.trackingCode} · {order.tableName}
                </p>
                <OrderCreatedAt value={order.createdAt} />
                <div
                  className={`mt-5 flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold ${getOrderStatusClass(order.status)}`}
                >
                  <IconClock size={18} /> Trạng thái:{" "}
                  {orderStatusLabels[order.status] ?? order.status}
                </div>
                {realtimeStatusMessage && (
                  <p
                    role="status"
                    className={`mt-3 text-xs ${realtimeStatus === "error" ? "text-[#a13f2a]" : "text-[#846e63]"}`}
                  >
                    {realtimeStatusMessage}
                  </p>
                )}
              </div>
              <div className="mt-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#eadfd7]">
                <h3 className="mb-3 font-bold">Món đã gọi</h3>
                {order.items.map((item) => (
                  <div
                    key={item.itemId}
                    className="flex justify-between gap-4 border-b border-[#f2e9e3] py-3 last:border-0"
                  >
                    <span className="text-sm">
                      {item.name}{" "}
                      <span className="text-[#9a887e]">× {item.quantity}</span>
                    </span>
                  </div>
                ))}
                <div className="mt-3 flex justify-between text-sm">
                  <span className="text-[#775d50]">Tổng cộng</span>
                  <strong className="text-base text-[#9a442d]">
                    {formatPrice(order.total)}
                  </strong>
                </div>
              </div>
            </div>
            <div className="border-t border-[#eadfd7] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                onClick={() => setScreen("menu")}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#9a442d] font-bold text-white transition hover:bg-[#813721]"
              >
                Gọi thêm món <IconPlus size={18} />
              </button>
            </div>
          </section>
        )}

        {manualEntry && (
          <div
            className="fixed inset-0 z-40 flex items-end justify-center bg-[#2f1b13]/45 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="table-dialog-title"
          >
            <div className="w-full max-w-[430px] rounded-t-[28px] bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px]">
              <div className="mx-auto mb-5 h-1.5 w-10 rounded-full bg-[#e9ddd5] sm:hidden" />
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#9a442d]">
                    Bếp Nhà
                  </p>
                  <h2
                    id="table-dialog-title"
                    className="mt-1 text-xl font-bold"
                  >
                    Nhập mã bàn
                  </h2>
                </div>
                <IconMapPin size={28} className="text-[#9a442d]" />
              </div>
              <form onSubmit={joinByTableCode}>
                <label
                  htmlFor="table-code"
                  className="mb-2 block text-sm font-semibold"
                >
                  Mã định danh bàn
                </label>
                <input
                  id="table-code"
                  autoFocus
                  autoCapitalize="characters"
                  maxLength={10}
                  value={enteredCode}
                  onChange={(event) => {
                    setEnteredCode(event.target.value.toUpperCase());
                    setError("");
                  }}
                  placeholder="Ví dụ: TB23U6A8QK"
                  className="h-12 w-full rounded-xl border border-[#e6d8cf] bg-[#fffdfa] px-4 text-base font-semibold outline-none placeholder:text-[#c1afa4] focus:border-[#9a442d] focus:ring-2 focus:ring-[#9a442d]/15"
                />
                <p className="mt-2 text-xs text-[#846e63]">
                  Nhập mã in trên QR hoặc do nhân viên cung cấp.
                </p>
                {error && (
                  <p className="mt-3 text-sm text-[#a13f2a]" role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className="mt-4 h-12 w-full rounded-xl bg-[#9a442d] font-bold text-white transition hover:bg-[#813721]"
                >
                  Tham gia bàn
                </button>
                <button
                  type="button"
                  onClick={() => setManualEntry(false)}
                  className="mt-2 w-full rounded-lg py-2 text-sm font-medium text-[#846e63] hover:bg-[#f8f1eb]"
                >
                  Đóng
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
