# Phiro frontend test: client asset library

A React app on top of the Phiro mock API. It has three pages:

| Page    | Route           | What it does                                                                                                                                               |
| ------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library | `/`             | All 10,000 assets in a responsive grid with infinite scroll, search by name, lazy-loaded images                                                            |
| Asset   | `/products/:id` | A 360° viewer over all 36 frames (drag, swipe, pinch and Ctrl + scroll zoom, keyboard), and a button that starts the long-running job                      |
| Jobs    | `/jobs`         | Every job started from this browser: Queued, In progress, Completed, Failed or Cancelled, with progress, a cancel action, and finished jobs kept on screen |

## Requirements

- Node.js 22.12 or newer (npm comes with it)
- Docker Desktop, for the backend (and optionally the frontend)
- The image library ZIP described in the [root README](../README.md), extracted so that `./assets/manifest.json` exists

## Run it locally

From the repository root (the folder above this one):

```bash
# 1. Start the backend on http://localhost:8000
docker compose up --build -d api

# 2. Start the frontend on http://localhost:5173
cd frontend
npm ci
npm run dev
```

Vite proxies `/api` and `/img` to `http://localhost:8000`, so the browser sees one origin.
If the backend runs elsewhere, start the frontend with `API_URL=http://localhost:8001 npm run dev`.

Stop it: `Ctrl + C` in the frontend terminal, then `docker compose down` in the repository root.

## Run everything with Docker

From the repository root:

```bash
docker compose up --build -d    # backend on :8000, frontend on http://localhost:3000
docker compose down             # stop both
```

The frontend image builds the app and serves it with nginx, which proxies `/api` and `/img` to
the `api` service and passes Server-Sent Events through without buffering.
Port 3000 taken? `WEB_PORT=3001 docker compose up --build -d`.

## Tests and checks

```bash
# in frontend/
npm test              # unit and component tests (Vitest, Testing Library, MSW)
npm run typecheck     # TypeScript
npm run lint          # Oxlint: correctness, React hooks, accessibility and Vitest rules
npm run format:check  # Prettier (npm run format rewrites the files)
npm run build         # production build into dist/
npm run preview       # serve dist/ on http://localhost:4173, with the same proxy
```

The tests run in jsdom against a mocked API (MSW), so they need no backend. Oxlint is used instead of
ESLint because typescript-eslint does not support TypeScript 7 yet. The tests cover:

- **API client:** error bodies, 429 with `Retry-After`, empty query parameters
- **Library:** at least 10 assets on a 1366 × 768 laptop, infinite scroll to the next cursor, search starting again without a cursor, empty and error states
- **360° viewer:** frame maths (wrapping, drag distance, zoom around a point, pan limits, load order), keyboard, drag, pinch, double-tap and double-click zoom, failed images
- **Asset page:** the job button stays disabled until the backend accepts the job, then links to it; errors; unknown asset
- **Jobs:** status and progress, cancel with its acknowledgement and the 409 case, jobs the server has expired, persistence

## How it works

**Library.** `useInfiniteQuery` (TanStack Query) walks the API's cursors; the cursor is never
changed, and a new search starts again from the first page. The grid is
virtualised by rows (`@tanstack/react-virtual`), so only the visible cards are in the DOM even
after thousands of assets, and the next page is fetched three rows before the end. Images use `loading="lazy"`. Search is
debounced by 300 ms and lives in the URL, so it survives a reload and the back button.

**360° viewer.** Written for this test on a `<canvas>`, without a viewer library
(`src/features/product/Viewer360.tsx`; in `viewer/`: loading in `useFramePreloader`, drawing and the current view in `useViewTransform`, touch, mouse and keyboard input in `useViewerGestures`, maths in `viewerMath`):

- All 36 frames are preloaded and decoded, six at a time: first frame 0, then every fourth frame so a coarse full turn works early, then the rest. Until a frame arrives the nearest loaded one is shown.
- Dragging across the whole viewer turns the product once, and a quick release keeps it turning briefly (off when the system asks for reduced motion).
- Two fingers pinch to zoom and pan; Ctrl or ⌘ + scroll (and trackpad pinch) zooms at the pointer; double-tap or double-click zooms in and out; once zoomed, one finger pans.
- Until you zoom, vertical swipes still scroll the page on phones.
- The canvas is drawn at the screen's pixel density, once per animation frame, so React does not re-render for every pointer move.
- For the keyboard and screen readers the viewer is a slider: arrows turn it, + and − zoom, 0 resets.

**Jobs.** The button is disabled from the click until the API answers `202`, and the job ID is
shown at once with a link to its status. The API has no "list jobs" endpoint, so jobs started
in this browser are kept in `localStorage`. Each unfinished job is followed with Server-Sent
Events, and with polling every 2.5 s if SSE fails. Cancel is disabled until the server answers,
and a `409` (already finished) is explained. The server forgets finished jobs after 10 minutes;
the page then keeps the last known state and says so.

**Errors.** API errors show the server's message. A `429` is retried up to twice when
`Retry-After` is short, and otherwise explained. Network errors offer a retry.

**Layout.** One grid from 2 columns on phones to 7 on wide screens, a sticky viewer beside the
details on desktop, a skip link, visible focus and reduced-motion support.
A neutral, warm palette suits furniture photography and keeps attention on the products.

## Project structure

```text
src/
  api/          fetch client, types, endpoints
  features/
    catalog/    library page, grid, search box
    product/    asset page, 360° viewer, job button
    jobs/       jobs page, job store, SSE watchers
    status.ts   status names and colours
  ui/           Button, Badge, Alert, ProgressBar
  lib/          small hooks
  test/         MSW handlers and test helpers
```

## Use of AI

This frontend was built with the help of Claude (Anthropic), used as a coding assistant:

- Claude read the backend code and API documentation, proposed the structure, and wrote most of the code, tests, Dockerfile and this README.
- I set the direction, chose between options (for example writing the 360° viewer on a canvas instead of using a library), and reviewed and tested the result.

[`AGENTS.md`](AGENTS.md) (loaded by `CLAUDE.md`) holds the commands, layout and rules given to the assistant.

No code was reused from earlier projects.
