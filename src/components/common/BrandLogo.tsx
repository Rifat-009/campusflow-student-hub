import {cn} from '@/src/utils/cn';

export function BrandLogo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="7" className="fill-indigo-600 dark:fill-indigo-500" />
        <path
          d="M7.5 18.5C9.5 18.5 10.5 11.5 14 11.5C17.5 11.5 17 16.5 20.5 16.5"
          stroke="white"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="14" cy="8.5" r="1.7" fill="white" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          CampusFlow
        </span>
      )}
    </div>
  );
}
