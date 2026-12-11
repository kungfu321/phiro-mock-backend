import type { ReactNode } from 'react';
import { cx } from './cx';

export type Tone = 'neutral' | 'draft' | 'review' | 'approved' | 'archived' | 'danger' | 'accent';

const tones: Record<Tone, string> = {
  neutral: 'bg-subtle text-muted',
  draft: 'bg-draft-soft text-draft',
  review: 'bg-review-soft text-review',
  approved: 'bg-approved-soft text-approved',
  archived: 'bg-archived-soft text-archived',
  danger: 'bg-danger-soft text-danger',
  accent: 'bg-accent-soft text-accent',
};

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
