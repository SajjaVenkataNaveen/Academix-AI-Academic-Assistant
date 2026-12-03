# Academix production deployment

Academix uses a Vite React frontend on Vercel, a Dockerized NestJS API on Render, and PostgreSQL managed by Render. The browser calls the Render API directly; Vercel does not proxy uploads.

## Before deploying

- Push the repository to GitHub without committing either `.env` file. The repository `.gitignore` excludes runtime environment files.
- Have a Google Gemini API key available for the backend only. Never put it in a `VITE_*` variable.
- Uploaded PDFs are stored on the backend filesystem, so production requires the persistent Render disk configured by `render.yaml`.

## Render: database and backend

The repository contains a Blueprint at `render.yaml`. It creates the PostgreSQL database, Docker web service, health check, and persistent upload disk together.

1. In Render, choose **New > Blueprint**, connect `SajjaVenkataNaveen/Academix-AI-Academic-Assistant`, and select the repository's `render.yaml`.
2. Review Render's current pricing before applying. The Blueprint uses a paid web service, managed PostgreSQL, and a persistent disk.
3. When prompted for `GEMINI_API_KEY`, enter it as a private Render environment value.
4. Set `FRONTEND_URLS` to the exact browser origin that Vercel will use, for example `https://your-project.vercel.app`. Do not add a trailing path or use `*`. Multiple origins may be comma-separated.
5. Keep `DATABASE_URL` connected to the database's internal Render connection string. Keep the generated `JWT_SECRET` private. Render supplies `PORT`; the application listens on it.
6. Deploy the Blueprint. The Docker image installs Poppler and English Tesseract data, then starts with:

   ```text
   npx prisma migrate deploy && node dist/main.js
   ```

   Pending checked-in migrations are applied without resetting production data. Demo accounts are not seeded automatically.
7. Copy the backend service's actual Render URL. Verify `https://<actual-render-service>/health` returns a successful response containing `{"status":"ok"}`. The health check performs a database query.

### Render backend environment variables

Required:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Render PostgreSQL internal connection string; use the Blueprint `fromDatabase` value. |
| `JWT_SECRET` | A long random secret; let Render generate it. |
| `GEMINI_API_KEY` | Google Gemini API key, stored privately in Render. |
| `FRONTEND_URLS` | Exact Vercel origin(s), comma-separated if needed. |

Recommended/automatic:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Supplied by Render; do not hardcode a public port. |
| `UPLOAD_DIR` | `/app/uploads` (already set in the Docker image). |
| `POPPLER_BIN_PATH` | `/usr/bin` (already set in the Docker image). |
| `TESSERACT_LANG_PATH` | `/usr/share/tesseract-ocr/5/tessdata` (already set in the Docker image). |
| `MAX_UPLOAD_SIZE_MB` | `50`, matching the frontend limit. |
| `GEMINI_MODEL` | Optional; defaults to the value in `backend/.env.example`. |
| `GEMINI_FALLBACK_MODEL` | Optional; leave empty unless a fallback model is configured. |

The Docker build uses a non-secret, build-only PostgreSQL URL solely so Prisma can generate its client. No database connection is made during image build. Runtime migrations use the real Render `DATABASE_URL`.

## Vercel: frontend

1. In Vercel, import the same GitHub repository.
2. Set **Root Directory** to `frontend` and use the Vite framework preset.
3. Use these build settings:

   ```text
   Build command: npm run build
   Output directory: dist
   Install command: npm ci
   ```

4. Set `VITE_API_BASE_URL` for each environment that will be used. Its value must be the actual Render backend origin, with no `/api` suffix. Example shape: `https://<actual-render-service>.onrender.com`.
5. Optionally set `VITE_MAX_UPLOAD_SIZE_MB=50`.
6. Deploy the frontend, then add its actual production origin to Render's `FRONTEND_URLS` and redeploy the backend if that value changed.

`frontend/vercel.json` rewrites client-side routes to `index.html`, so refreshing `/documents`, `/chat`, or `/admin/users` works. The Vercel build rejects missing, localhost, or non-HTTPS backend URLs.

### Vercel environment variables

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | Actual HTTPS Render API origin. |
| `VITE_MAX_UPLOAD_SIZE_MB` | Optional `50`. |

Only non-secret values belong in Vercel. Do not configure `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, or demo passwords as `VITE_*` variables because Vite embeds them in the browser bundle.

## Production verification

1. Check `/health` on the Render API.
2. Register and log in as a student.
3. Seed privileged accounts only if needed, using private Render values for `DEMO_FACULTY_*` and `DEMO_ADMIN_*`, then run `npm run db:seed` from a controlled Render shell or one-off job.
4. Log in as faculty/admin and upload a small text PDF and a scanned PDF. Confirm extraction, OCR, Gemini embedding, and database indexing succeed.
5. Create a conversation for the document, ask a question, and confirm the response includes sources.
6. Confirm students cannot upload documents or access user management.
7. Refresh frontend deep links directly and sign out/in again.
8. Redeploy the backend and confirm previously uploaded PDFs still work. This depends on the Render persistent disk remaining attached.

## Known production requirements and limitations

- Uploaded PDFs are stored on the Render disk, not object storage. The disk must remain attached and has finite capacity; backups and scaling to multiple API instances require a future object-storage design.
- OCR is configured for English (`eng`) only by the Docker image.
- Document indexing and chat require Gemini API access, quota, and a compatible model configuration.
- The managed database must remain reachable from the Render service. Prisma migrations run at every container start and should remain backward-compatible with rolling deployments.
- No local data, accounts, documents, or conversations are migrated automatically.

## Local container smoke test

With Docker available, from the repository root:

```bash
docker build -t academix-api ./backend
docker run --rm -p 3000:3000 --env-file backend/.env \
  -e UPLOAD_DIR=/app/uploads \
  -e POPPLER_BIN_PATH=/usr/bin \
  -e TESSERACT_LANG_PATH=/usr/share/tesseract-ocr/5/tessdata \
  -v academix-uploads:/app/uploads \
  academix-api
```

Use a database hostname reachable from the container. For Docker Desktop, a database on the host is normally reached with `host.docker.internal`, not `localhost`.
