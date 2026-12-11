import { NavLink, Outlet, ScrollRestoration } from 'react-router';
import { useActiveJobCount } from '../features/jobs/jobStore';
import { cx } from '../ui';

const navClass = ({ isActive }: { isActive: boolean }) =>
  cx(
    'inline-flex h-10 items-center gap-2 border-b-2 px-3 text-[13px] font-medium uppercase tracking-[0.08em] transition-colors',
    isActive ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink',
  );

export function Layout() {
  const active = useActiveJobCount();
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <NavLink to="/" className="flex items-center gap-2.5 text-ink no-underline" aria-label="Asset library home">
            <span className="text-lg font-bold uppercase tracking-[0.2em]">Studio</span>
            <span className="hidden text-[13px] text-muted sm:inline">Client asset library</span>
          </NavLink>
          <nav aria-label="Main" className="flex gap-1">
            <NavLink to="/" end className={navClass}>
              Library
            </NavLink>
            <NavLink to="/jobs" className={navClass}>
              Jobs
              {active > 0 && (
                <span className="min-w-5 bg-ink px-1.5 text-center text-xs leading-5 text-white">
                  {active}
                  <span className="sr-only"> active</span>
                </span>
              )}
            </NavLink>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-10">
        <Outlet />
      </main>
      {/* Back from an asset returns to the same place in the library. */}
      <ScrollRestoration />
    </>
  );
}
