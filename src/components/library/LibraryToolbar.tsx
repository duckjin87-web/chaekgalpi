import type { BookStatus } from "../../types";

const STATUS_OPTIONS: { value: BookStatus | "전체"; label: string }[] = [
  { value: "전체", label: "전체" },
  { value: "읽는중", label: "읽는 중" },
  { value: "읽고싶음", label: "읽고 싶음" },
  { value: "완독", label: "완독" },
];

interface LibraryToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: BookStatus | "전체";
  onStatusFilterChange: (value: BookStatus | "전체") => void;
}

export default function LibraryToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
}: LibraryToolbarProps) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {/* iOS 검색 막대 */}
      <label className="search-bar flex min-w-0 flex-[1_1_100%] items-center gap-1.5 rounded-[var(--r-ctl)] bg-stone-900/[0.07] px-3">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8e8e93" strokeWidth="2.4" strokeLinecap="round">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5L20 20" />
        </svg>
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="제목, 저자, 태그 검색"
          aria-label="책 검색"
          className="h-11 min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none placeholder:text-stone-400"
        />
      </label>
      {/* iOS 세그먼트 컨트롤 */}
      <div role="radiogroup" aria-label="읽기 상태" className="seg segmented flex-[1_1_100%]">
        {STATUS_OPTIONS.map((o) => {
          const on = statusFilter === o.value;
          return (
            <button
              key={o.value}
              role="radio"
              aria-checked={on}
              onClick={() => onStatusFilterChange(o.value)}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
