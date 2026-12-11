import { memo, useState } from 'react';
import { Link } from 'react-router';
import type { Asset } from '../../api/types';
import { Badge, cx } from '../../ui';
import { ASSET_STATUS_LABEL, ASSET_TONE } from '../status';

export const ProductCard = memo(function ProductCard({ asset }: { asset: Asset }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <Link
      to={`/products/${asset.id}`}
      state={{ asset }}
      className="group flex h-full flex-col text-ink no-underline transition-colors hover:bg-surface"
    >
      <div className={cx('relative aspect-square overflow-hidden', !loaded && 'skeleton')}>
        <img
          src={asset.url}
          alt=""
          width={asset.width}
          height={asset.height}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className={cx(
            'size-full object-contain p-[10%] transition duration-500 group-hover:scale-[1.03]',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
        />
        <span
          aria-hidden="true"
          className="absolute right-3 top-3 text-[11px] font-semibold tracking-[0.06em] text-muted"
        >
          360°
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 px-3 pb-3 sm:px-4">
        <span className="truncate text-[13px] font-medium uppercase tracking-[0.04em]">{asset.name}</span>
        <span className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
          <span className="truncate">{asset.project}</span>
          <Badge tone={ASSET_TONE[asset.status]} className="ml-auto shrink-0">
            {ASSET_STATUS_LABEL[asset.status]}
          </Badge>
        </span>
      </div>
    </Link>
  );
});

export function CardSkeleton() {
  return (
    <div className="flex h-full flex-col" aria-hidden="true">
      <div className="skeleton aspect-square" />
      <div className="skeleton mx-3 mt-3 h-3 sm:mx-4" />
      <div className="skeleton mx-3 mt-2 h-3 w-3/5 sm:mx-4" />
    </div>
  );
}
