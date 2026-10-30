import { Icons } from "../icons";

type PaginationProps = {
  page: number;
  pageCount: number;
  totalItems: number;
  pageSize: number;
  itemLabel: string;
  onPageChange: (page: number) => void;
};

export function Pagination({
  page,
  pageCount,
  totalItems,
  pageSize,
  itemLabel,
  onPageChange,
}: PaginationProps) {
  const firstItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, totalItems);

  return (
    <div className="pagination-bar" aria-label={`${itemLabel}分页`}>
      <span className="pagination-summary">
        共 {totalItems} 条{itemLabel}，当前显示 {firstItem}-{lastItem}
      </span>
      <div className="pagination-controls">
        <button
          type="button"
          className="icon-btn"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="上一页"
          title="上一页"
        >
          <Icons.ChevronLeft />
        </button>
        <span className="pagination-page" aria-live="polite">
          第 {page} / {pageCount} 页
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pageCount}
          aria-label="下一页"
          title="下一页"
        >
          <Icons.ChevronRight />
        </button>
      </div>
    </div>
  );
}
