import type { ReactNode } from 'react';
import { cx } from './cx';

const tones = {
  info: 'bg-subtle text-ink',
  success: 'bg-approved-soft text-approved',
  error: 'bg-danger-soft text-danger',
};

export function Alert({
  tone = 'info',
  children,
  action,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm', tones[tone], className)}
    >
      <div className="min-w-0">{children}</div>
      {action}
    </div>
  );
}
