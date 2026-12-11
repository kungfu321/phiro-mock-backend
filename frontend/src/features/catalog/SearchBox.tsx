interface Props {
  text: string;
  onText: (value: string) => void;
}

/** The search box: search by product name, as the brief asks. */
export function SearchBox({ text, onText }: Props) {
  return (
    <form role="search" className="relative w-full lg:max-w-md" onSubmit={(event) => event.preventDefault()}>
      <label htmlFor="catalog-search" className="sr-only">
        Search assets by name
      </label>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-3.5 size-5 text-muted"
      >
        <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        id="catalog-search"
        type="search"
        placeholder="Search by name"
        value={text}
        maxLength={100}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(event) => onText(event.target.value)}
        className="h-12 w-full appearance-none border border-line bg-surface pl-11 pr-11 text-base outline-none transition focus:border-ink focus:ring-4 focus:ring-accent-soft [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button
          type="button"
          onClick={() => onText('')}
          aria-label="Clear search"
          className="absolute right-1.5 top-1.5 grid size-9 place-items-center text-xl text-muted hover:bg-subtle"
        >
          ×
        </button>
      )}
    </form>
  );
}
