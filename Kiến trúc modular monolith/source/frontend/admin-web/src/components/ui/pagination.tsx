'use client';

import { Button } from '@/components/ui/button';

interface Props {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (n: number) => void;
  /** Đơn vị hiển thị trong dòng tóm tắt, vd "món", "danh mục", "bàn". */
  unit?: string;
}

const VISIBLE_PAGE_COUNT = 5;
const SIBLING_COUNT = Math.floor(VISIBLE_PAGE_COUNT / 2);

/**
 * Hiện năm trang liên tiếp quanh trang hiện tại, đồng thời giữ trang đầu/cuối.
 * '…' là placeholder cho khoảng bị ẩn (không phải nút bấm).
 */
function getPageRange(page: number, totalPages: number): (number | '…')[] {
  if (totalPages <= VISIBLE_PAGE_COUNT) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  let start = Math.max(page - SIBLING_COUNT, 1);
  const end = Math.min(start + VISIBLE_PAGE_COUNT - 1, totalPages);
  start = Math.max(end - VISIBLE_PAGE_COUNT + 1, 1);

  const pages: (number | '…')[] = [];
  if (start > 1) pages.push(1);
  if (start > 2) pages.push('…');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < totalPages - 1) pages.push('…');
  if (end < totalPages) pages.push(totalPages);
  return pages;
}

/**
 * Phân trang dùng chung cho mọi bảng admin: dòng tóm tắt + dải nút số trang.
 * Tự ẩn khi không có dữ liệu. Tự rút gọn (…) khi có nhiều trang để không tràn ngang.
 */
export function Pagination({ page, pageSize, total, onPageChange, unit = 'mục' }: Props) {
  if (total === 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const range = getPageRange(page, totalPages);

  return (
    <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span>Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} trên {total} {unit}</span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>‹</Button>
        {range.map((n, i) =>
          n === '…' ? (
            <span key={`ellipsis-${i}`} className="px-1 select-none">…</span>
          ) : (
            <Button key={n} size="icon-sm"
              variant={page === n ? 'default' : 'outline'}
              className={page === n ? 'bg-primary text-primary-foreground hover:bg-primary-dark' : ''}
              onClick={() => onPageChange(n)}>
              {n}
            </Button>
          ),
        )}
        <Button variant="outline" size="icon-sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>›</Button>
      </div>
    </div>
  );
}
