import { OrderCreatedAt } from "../OrderCreatedAt";
import { Banknote, CreditCard, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { CashierPaymentOption, Order } from '@/types/order';
import type { OnlinePaymentProvider } from '@/services/order.service';

const paymentOptions: {
  id: CashierPaymentOption;
  label: string;
  description: string;
  icon: typeof Banknote;
}[] = [
  {
    id: 'CASH',
    label: 'Tiền mặt',
    description: 'Thu ngân xác nhận đã nhận tiền',
    icon: Banknote,
  },
  {
    id: 'VNPAY',
    label: 'VNPay',
    description: 'Thanh toán qua cổng VNPay',
    icon: QrCode,
  },
  {
    id: 'STRIPE',
    label: 'Stripe',
    description: 'Thanh toán bằng thẻ qua Stripe',
    icon: CreditCard,
  },
];

interface Props {
  tableName: string; orders: Order[]; total: number;
  method: CashierPaymentOption; onMethod: (m: CashierPaymentOption) => void;
  onlineProviders: OnlinePaymentProvider[];
  onConfirm: () => void; onClose: () => void;
  /** True while a hosted payment redirect is being created. */
  processing?: boolean;
}

export function PaymentPanel({ tableName, orders, total, method, onMethod, onlineProviders, onConfirm, onClose, processing = false }: Props) {
  return (
    <div className="flex flex-col rounded-xl border border-zinc-200 bg-zinc-50 p-4 shadow-sm">
      <h2 className="mb-3 font-bold text-zinc-900 text-xl">Thanh toán — {tableName}</h2>
      <div className="mb-3 flex-1 space-y-4 overflow-y-auto text-sm pr-1">
        {orders.map(o => (
          <div key={o.id} className="border-b border-zinc-200 pb-3 last:border-b-0 last:pb-0">
            <div className="font-bold text-zinc-900 text-base">Đơn #{o.trackingCode}</div>
            <div className="mb-2"><OrderCreatedAt value={o.createdAt} /></div>
            
            <table className="w-full text-sm border-collapse text-left">
              <thead>
                <tr className="border-b border-zinc-200 text-sm font-semibold text-zinc-500 uppercase tracking-wide">
                  <th className="py-1 px-1 font-semibold text-left">Tên món</th>
                  <th className="py-1 px-1 font-semibold text-right w-[80px]">Đơn giá</th>
                  <th className="py-1 px-1 font-semibold text-center w-[40px]">SL</th>
                  <th className="py-1 px-1 font-semibold text-right w-[100px]">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {o.items.map((it, i) => (
                  <tr key={i} className="text-zinc-800 text-sm hover:bg-zinc-100/50">
                    <td className="py-1.5 px-1 pr-2 max-w-[150px] truncate font-medium">
                      {it.name}
                      {it.note && <span className="text-zinc-600 text-xs block mt-0.5 font-normal">- {it.note}</span>}
                    </td>
                    <td className="py-1.5 px-1 text-right text-zinc-500 tabular-nums">
                      {it.price !== undefined ? `${it.price.toLocaleString('vi-VN')}đ` : ''}
                    </td>
                    <td className="py-1.5 px-1 text-center font-medium tabular-nums">
                      {it.quantity}
                    </td>
                    <td className="py-1.5 px-1 text-right font-semibold text-zinc-900 tabular-nums">
                      {it.price !== undefined
                        ? `${(it.quantity * it.price).toLocaleString('vi-VN')}đ`
                        : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      
      <div className="mb-4 border-t border-zinc-200 pt-3 flex justify-between items-center">
        <span className="text-sm font-bold text-zinc-700">TỔNG CỘNG</span>
        <span className="text-2xl font-black text-zinc-900">{total.toLocaleString('vi-VN')}đ</span>
      </div>
      
      <div className="mb-4 space-y-2">
        {paymentOptions
          .filter(({ id }) => id === 'CASH' || onlineProviders.includes(id))
          .map(({ id, label, description, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={method === id}
            onClick={() => onMethod(id)}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors',
              method === id
                ? 'border-zinc-900 bg-zinc-100 ring-2 ring-zinc-900/10'
                : 'border-zinc-200 bg-white hover:bg-zinc-100',
            )}
          >
            <Icon className="size-5 shrink-0 text-zinc-700" />
            <span>
              <span className="block text-sm font-semibold text-zinc-900">{label}</span>
              <span className="block text-xs text-zinc-500">{description}</span>
            </span>
          </button>
          ))}
      </div>
      <Button className="mb-2 w-full h-10 bg-zinc-900 font-bold text-white hover:bg-zinc-800 text-base" onClick={onConfirm} disabled={processing}>
        {processing
          ? 'Đang tạo phiên thanh toán...'
          : method === 'CASH'
            ? 'Xác nhận đã nhận tiền'
            : `Thanh toán qua ${method === 'VNPAY' ? 'VNPay' : 'Stripe'}`}
      </Button>
      <Button variant="outline" className="w-full h-10 border-zinc-200 text-zinc-700 hover:bg-zinc-100 text-base" onClick={onClose} disabled={processing}>Đóng</Button>
    </div>
  );
}
