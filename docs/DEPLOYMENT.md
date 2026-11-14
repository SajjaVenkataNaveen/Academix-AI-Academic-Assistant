# Deploy Academix AI

The React frontend runs on Vercel. The NestJS API, PostgreSQL, and persistent PDF storage run on Render. Vercel Functions' upload limits do not fit the current 50 MB upload API, so the browser sends API requests directly to Render.

## Render backend and database

1. Connect this GitHub repository to Render and create a Blueprint from the root `render.yaml`.
2. Review Render's current price estimate before applying it. This Blueprint selects a paid Starter API, a paid Basic 256 MB PostgreSQL database with 5 GB storage, and a 1 GB upload disk. It does not use a temporary free database. See [Render pricing](https://render.com/pricing).
3. Set `GEMINI_API_KEY` privately in Render. Set `FRONTEND_URLS` to your exact production Vercel origin, such as `https://your-project.vercel.app`. Multiple allowed origins can be comma-separated. Do not use a wildcard.
4. Render generates a new `JWT_SECRET` and injects the database's internal connection string. External database connections are disabled by the Blueprint.
5. Deploy. The Docker image includes Linux Poppler and English OCR language data. Startup applies pending Prisma migrations with `prisma migrate deploy`, then starts the API. It does not reset the database or seed demo accounts automatically.
6. Confirm `https://<your-api>.onrender.com/health` returns `{"status":"ok"}`. This checks a real database query.

Only `/app/uploads` is persistent in the API container. `UPLOAD_DIR` points there. Linux uses `/usr/bin` for Poppler and the packaged OCR language data; the Windows `.tools` directory is excluded from the image.

The cloud database starts empty. Existing local accounts, documents, uploaded PDFs, and conversations are not transferred automatically. To create demo accounts, set the four `DEMO_*` variables privately in Render and run `npm run db:seed` from the Render service shell. Use new deployment passwords. `npm run verify:demo` can then check backend login and authorization against that database.

## Vercel frontend

1. Import the same GitHub repository into Vercel and set **Root Directory** to `frontend`.
2. Use the Vite preset, build command `npm run build`, and output directory `dist`.
3. Add `VITE_API_BASE_URL=https://<your-api>.onrender.com` for Production and any Preview environments you intend to use.
4. Optionally set `VITE_MAX_UPLOAD_SIZE_MB=50` to match the backend.
5. Deploy and copy the exact production frontend origin into Render's `FRONTEND_URLS`. Redeploy the backend after changing its environment. Preview frontend origins must be explicitly allowed separately if used.

`frontend/vercel.json` supports refreshing deep links such as `/documents` and `/admin/users`. Vercel builds fail with a clear message if the backend URL is missing or points to localhost. Frontend `.env` files are excluded from CLI deployments. Never add `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, or demo passwords to Vercel's `VITE_*` variables.

## Verify the live deployment

- Open `/health` on the Render API and check its database status.
- Register a student and sign in. Confirm dashboard data loads from Render.
- Seed the privileged demo accounts in Render, then test faculty and admin login through the Vercel frontend.
- Upload a small PDF as faculty, confirm indexing succeeds, and ask a document question.
- Confirm students cannot upload documents or open user management.
- Refresh `/documents` directly and verify that Vercel serves the React app.
- Sign out and confirm protected pages return to `/login`.
- Redeploy the API and confirm previously uploaded documents remain available.

## Local container check

With Docker installed, run from the repository root:

```bash
docker build -t academix-api ./backend
docker run --rm -p 3000:3000 --env-file backend/.env -e UPLOAD_DIR=/app/uploads -e POPPLER_BIN_PATH=/usr/bin -v academix-uploads:/app/uploads academix-api
```

Use a container-reachable PostgreSQL URL in the environment. On Docker Desktop, a host database is usually reachable using `host.docker.internal`, not `localhost`. Keep cloud secrets out of committed files and command-line arguments.
