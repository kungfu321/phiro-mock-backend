import { cx } from './cx';

export function ProgressBar({
  value,
  label,
  valueText,
  barClassName,
  animated,
}: {
  value: number;
  label: string;
  valueText?: string;
  barClassName?: string;
  animated?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-valuetext={valueText}
      className="h-2 w-full overflow-hidden bg-subtle"
    >
      <div
        className={cx(
          'h-full transition-[width] duration-500 ease-out',
          barClassName ?? 'bg-ink',
          animated && 'progress-stripes',
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
