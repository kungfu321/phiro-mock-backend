# Phiro Mock API

> **Frontend:** the React app for this test is in [`frontend/`](frontend/). Setup, tests, start and stop steps are in [frontend/README.md](frontend/README.md).

The mock backend for the Phiro frontend test: 10,000 assets (cursor pagination, filters,
search), a 360° viewer (36 frames for every asset) and simulated long-running jobs.

## Run it (Docker)

You need Docker Desktop

1. Download the image library ZIP from Google Drive: `https://drive.google.com/drive/u/0/folders/1-ndtBh9LZIKL2LDPncBwklS6FVm91qzO`
2. Extract it into this root folder, so that `./assets/manifest.json` exists
   (`./assets` holds about 3,000 PNGs, `manifest.json` and `frames/`).
3. Start the API:

   docker compose up --build -d

4. Open http://localhost:8000/docs for the full API documentation.
   Health check: http://localhost:8000/health returns `{"status": "ok", "assets_loaded": 10000}`.

Port 8000 already in use? Start with another port: `API_PORT=8001 docker compose up -d`
(PowerShell: `$env:API_PORT=8001; docker compose up -d`).

Stop it: `docker compose down`.

## Endpoints

| Endpoint                                             | What it does                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/assets?cursor=&limit=&project=&status=&q=` | One page of assets, newest first, with `next_cursor` and `total` |
| `GET /api/products/{asset_id}/frames`                | The 36 frames of an asset's 360° view                            |
| `POST /api/jobs`                                     | Starts a simulated long-running job (about 60 s)                 |
| `GET /api/jobs/{job_id}`                             | Status and progress of a job                                     |
| `POST /api/jobs/{job_id}/cancel`                     | Cancels a queued or running job                                  |
| `GET /api/jobs/{job_id}/events`                      | Job status as Server-Sent Events                                 |
| `GET /img/...`                                       | Images (URLs come from the API responses)                        |

`/docs` has every field, parameter and error.

## Things your frontend should handle

- **Paging with `next_cursor`.** Each page gives you a `next_cursor`, a bookmark for the next
  page. Send it back as `?cursor=` to get the next page; don't change it or build your own.
  Keep the same filters: when the filters or the search change, start again without a cursor.
  `next_cursor: null` means there are no more pages.
- **Slow responses.** Add `?delay=<ms>` to any `/api` request to simulate latency.
- **Rate limit:** 120 requests per minute per IP on `/api/*`. Over the limit you get
  429 with a `Retry-After` header (seconds). Images are not limited.
- **Errors** always look like `{"error": {"code": "...", "message": "..."}}`.
- **Images** are cached by the browser for a year; every asset and frame has its own URL.

## Troubleshooting

- **The container stops at once, and `docker compose logs` says "Image library not found" or
  "manifest.json not found":** the ZIP is not extracted into `./assets`.
  Check that `./assets/manifest.json` exists (not `./assets/assets/...`).
- **`unhealthy` or no connection:** check `docker compose ps` and `docker compose logs`.
