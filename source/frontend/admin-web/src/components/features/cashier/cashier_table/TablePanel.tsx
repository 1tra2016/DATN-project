import type { Order } from '@/types/order';
import type { CashierPaymentOption } from '@/types/order';
import type { OnlinePaymentProvider } from '@/services/order.service';
import type { Table } from '@/types/table';
import { TableList } from './TableList';
import { TableDetail } from './TableDetail';

export type TblStatus = 'WAITPAY' | 'SERVING' | 'EMPTY';

export interface Row extends Table {
  tblStatus: TblStatus;
  active: Order[];
  total: number;
}

function enrich(tables: Table[], orders: Order[]): Row[] {
  // Closed tables are excluded from the cashier board entirely.
  return tables.filter(t => t.status !== 'CLOSED').map(t => {
    const active = orders.filter(o => o.tableId === t.id);
    const tblStatus: TblStatus = !active.length ? 'EMPTY' : active.some(o => o.status === 'SERVED') ? 'WAITPAY' : 'SERVING';
    return { ...t, tblStatus, active, total: active.reduce((s, o) => s + o.totalAmount, 0) };
  });
}

interface Props {
  tables: Table[];
  orders: Order[];
  selectedTableId: number | null;
  paymentBlock: (id: number) => string | null;
  onSelectTable: (id: number) => void;
  onPayTable: (tableId: number, paymentMethod: 'CASH') => Promise<void>;
  onPayOrders: (tableId: number, orderIds: number[], paymentMethod: 'CASH') => Promise<void>;
  onOnlinePayment: (
    tableId: number,
    orderIds: number[],
    provider: Exclude<CashierPaymentOption, 'CASH'>,
  ) => Promise<string>;
  onlineProviders: OnlinePaymentProvider[];
}

export function TablePanel({ tables, orders, paymentBlock, selectedTableId, onSelectTable, onPayTable, onPayOrders, onOnlinePayment, onlineProviders }: Props) {
  const rows = enrich(tables, orders);
  const selected = rows.find(r => r.id === selectedTableId) ?? null;

  return (
    <div className="flex flex-1 overflow-hidden rounded-xl border border-border">
      <TableList rows={rows} selectedId={selectedTableId} onSelect={onSelectTable} />
      <TableDetail paymentBlock={paymentBlock} key={selected?.id ?? 'none'} selected={selected} onPayTable={onPayTable} onPayOrders={onPayOrders} onOnlinePayment={onOnlinePayment} onlineProviders={onlineProviders} />
    </div>
  );
}
