import { formatVnDateTime } from "@/lib/datetime";

export function OrderCreatedAt({ value }: { value?: string }) {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return (
    <time dateTime={value} className="block text-xs font-normal text-slate-600">
      Tạo lúc {formatVnDateTime(value)}
    </time>
  );
}
