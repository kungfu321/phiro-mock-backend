# AGENTS.md

Instructions for AI coding assistants working on the frontend. `CLAUDE.md` in this folder loads
this file, so every tool reads the same rules. The repository root belongs to Phiro's backend.

## What this repository is

This folder is the React frontend added to a fork of Phiro's mock backend for the Phiro frontend take-home test. Paths below are from the repository root, one level up.

| Path                                                                    | What                                                    | May be edited?                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| `frontend/`                                                             | React 19 + TypeScript + Vite app (the candidate's work) | Yes                                                         |
| `docker-compose.yml` (the `web` service), `.gitignore`, `.dockerignore` | Run and ignore rules                                    | Yes, carefully; keep the other services as Phiro wrote them |
| `README.md`, `README_en.md`                                             | Phiro's docs                                            | Only the one-line pointer to `frontend/README.md`           |
| `app/`, `tests/`, `scripts/`, `Dockerfile`, `pyproject.toml`, `uv.lock` | Phiro's backend                                         | **No.** It is the reference implementation of the API       |
| `assets/`                                                               | Image library from Google Drive                         | Never commit it (it is git-ignored)                         |

The brief asks for three pages: a catalog (infinite scroll, search by name, lazy images), a
product page (360° viewer, a button that starts a long-running job) and a jobs page (status,
progress, cancel, finished jobs stay on screen). Build only what it asks for.

## Commands

Run the frontend commands in this folder (Node 22.12 or newer).

```bash
npm ci                 # install
npm run dev            # http://localhost:5173, proxies /api and /img to API_URL (default http://localhost:8000)
npm test               # Vitest + Testing Library + MSW, no backend needed
npm run typecheck && npm run lint && npm run format:check && npm run build
```

From the repository root, `docker compose up --build -d` starts the backend on :8000 and the
frontend on http://localhost:3000. `./assets/manifest.json` must exist first.

**Before saying a change is done, run typecheck, lint, format:check and test, and report the
real result.** If something fails or was not run, say so.

## Facts about the API that are easy to get wrong

- Send `next_cursor` back unchanged; keep the search the same across pages; start again without a
  cursor when the search changes.
- `/api/*` allows 120 requests per minute per IP and answers 429 with `Retry-After`. Images are
  not limited.
- Jobs are simulated (about 60 s, no real work) and kept in the backend's memory. The API cannot
  list jobs, so the frontend keeps its own list in `localStorage`. Finished and cancelled jobs
  must stay visible.
- Every asset returns the same 36 frames (one turntable, one angle every 10°). Do not treat
  identical pictures as a bug.
- The error format is always `{"error": {"code": "...", "message": "..."}}`.

## Rules

- No new dependencies without a stated reason; no 360° or UI component library. The viewer is
  written by hand on purpose.
- Tests describe what a user sees (roles and labels, not class names). Mock the network with MSW,
  not `fetch`. Add a test with every bug fix.
- Keep the viewer usable by keyboard and screen readers, and respect reduced motion.
- No secrets in the repository. No `console.log` left in `frontend/src`.
- Do not edit the backend, and do not commit `assets/`, `node_modules/`, `dist/` or coverage output.

## Git

- This repository uses SHA-256 object IDs (`git init --object-format=sha256`). Use a recent git.
- Commit messages: `<type>: <description>` with type one of feat, fix, refactor, docs, test,
  chore, perf, ci. Prefer several small commits over one large one.
- Do not push, or open a pull request, unless asked.

## Using AI here

The take-home requires that AI use is declared. Keep the "Use of AI" section of `README.md` in this folder
accurate: if an assistant did substantial work, say so there, and never claim that code was
reviewed or tested by a person unless that is true.

## Layout

- `src/api/`: the only code that calls the backend. Types in `types.ts` mirror the API docs.
- `src/features/<page>/`: one folder per page (catalog, product, jobs). `features/status.ts` holds status names and colours.
- `src/features/product/viewer/`: the canvas 360° viewer. Pure maths in `viewerMath.ts` (unit tested), drawing in `useViewTransform`, input in `useViewerGestures`.
- `src/ui/`: small shared components. `src/lib/`: small hooks. `src/test/`: MSW handlers and setup.

## Things that have bitten before

- The viewer keeps the frame position and the zoom in refs and paints at most once per animation
  frame. Whatever cancels a pending paint must also clear `paintRequest`, or React `StrictMode`
  (which runs effect cleanups once on mount in dev) blocks every later paint and the canvas stays
  empty. `Viewer360.test.tsx` covers this by rendering inside `StrictMode`.
- `dragToFrames` decides which way the product turns. Dragging right moves to higher frames; that
  was checked by eye against the image set, so change it only after looking at the result.
- The jobs list is rebuilt from `localStorage` (`jobStore`). The API cannot list jobs, and a job
  the server has forgotten (404) is kept and marked as gone, never dropped.
