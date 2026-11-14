# Academix AI — Academic Knowledge Assistant

Academix AI is a full-stack academic knowledge platform that lets students ask questions about approved institutional PDFs and receive document-grounded answers with source references. Faculty manage the document library, while administrators manage users and roles.

## Features

- Student self-registration and JWT-based sign-in
- Protected, role-aware React routes for `STUDENT`, `FACULTY`, and `ADMIN`
- Responsive dashboards backed by live API data
- PDF upload, text extraction, OCR fallback, chunking, and Gemini embeddings
- Document-linked conversations with persistent history
- Retrieval-Augmented Generation (RAG) with similarity-ranked sources
- Source title, filename, chunk index, and relevance shown with responses
- Faculty/admin document management
- Admin user creation, editing, role assignment, and deletion
- Swagger API documentation

## Architecture

```text
React + Vite frontend
        │ REST + Bearer JWT
        ▼
NestJS API ── Prisma ORM ── PostgreSQL
        │
        ├── PDF text extraction / Tesseract OCR
        ├── Gemini Embedding 001
        └── Gemini answer generation
```

The backend stores users, documents, document chunks, conversations, messages, and response source metadata in PostgreSQL. The browser stores the access token in `sessionStorage`; this limits persistence to the current browser tab but remains exposed to JavaScript, so an HTTP-only cookie flow is recommended for a future production deployment.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, TypeScript, React Router, Axios, Tailwind CSS, Lucide React |
| Backend | NestJS 11, TypeScript, JWT, bcrypt, Swagger |
| Data | PostgreSQL, Prisma ORM |
| AI | Google Gemini, Gemini Embedding 001, cosine-similarity retrieval |
| Documents | Poppler (`pdftotext`, `pdftoppm`), Tesseract.js OCR fallback |

## Prerequisites

- Node.js 20 or newer
- PostgreSQL
- A Google Gemini API key
- Poppler available on `PATH` for PDF extraction (`pdftotext` and `pdftoppm`)

On Windows, download the ZIP from [Poppler for Windows releases](https://github.com/oschwartz10612/poppler-windows/releases), extract it, and set `POPPLER_BIN_PATH` in `backend/.env` to the directory containing both `pdftotext.exe` and `pdftoppm.exe` (usually `poppler-<version>/Library/bin`). Use an absolute path with forward slashes, then restart the backend. Alternatively, put that directory on `PATH` and restart the terminal. The optional local `backend/.tools` directory is ignored by Git. Scanned PDFs also require the Tesseract English language data, downloaded on first OCR use.

## Backend setup

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env` and set:

```dotenv
DATABASE_URL="postgresql://postgres:password@localhost:5432/academix?schema=public"
JWT_SECRET="replace-with-a-long-random-secret"
GEMINI_API_KEY="your-google-gemini-api-key"
PORT=3000
FRONTEND_URLS="http://localhost:5173,http://127.0.0.1:5173"
MAX_UPLOAD_SIZE_MB=50
```

Apply migrations:

```bash
npx prisma migrate deploy
```

Start the backend with `npm run start:dev`.

The development, build, and test commands generate the Prisma client automatically. After changing `backend/prisma/schema.prisma` while the server is running, run `npm run prisma:generate` from `backend` and restart the development server.

- API: `http://localhost:3000`
- Swagger: `http://localhost:3000/api`
- Prisma Studio: run `npx prisma studio` from `backend`

## Frontend setup

```bash
cd frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env`:

```dotenv
VITE_API_BASE_URL=http://localhost:3000
VITE_MAX_UPLOAD_SIZE_MB=50
```

Start the frontend with `npm run dev`, then open `http://localhost:5173`.

## Main workflows

### Student

1. Register or sign in.
2. Browse available documents.
3. Open **AI Assistant** and select a document.
4. Ask a question.
5. Read the grounded response and expand its source references.
6. Return to any previous conversation from the conversation sidebar.

### Faculty

1. Sign in with a faculty account created by an administrator.
2. Open **Documents**.
3. Upload a PDF (50 MB by default; configurable through the backend and frontend environment variables).
4. Wait for extraction, chunking, and embedding generation to finish.
5. Manage the resulting document library or use the assistant.

### Administrator

1. Sign in with an admin account.
2. Open **User management** to create or edit users and roles.
3. Manage documents with the same permissions as faculty.

Public registration always creates a `STUDENT`. Only an authenticated administrator can assign `FACULTY` or `ADMIN` roles through the protected users API.

## Faculty and admin demo accounts

Set these variables in your local `backend/.env` (never commit this file):

```dotenv
DEMO_FACULTY_EMAIL=faculty.demo@academix.local
DEMO_FACULTY_PASSWORD=
DEMO_ADMIN_EMAIL=admin.demo@academix.local
DEMO_ADMIN_PASSWORD=
```

Fill in two unique passwords with at least 12 characters and at most 72 UTF-8 bytes. Leave passwords out of `.env.example`, documentation, and frontend variables. The email addresses above are the defaults; you can configure different addresses for a separate demo environment.

From `backend`, run:

```bash
npm run db:seed
```

This generates the existing Prisma Client and invokes `prisma db seed` using the Prisma 7 `migrations.seed` configuration. It creates **Faculty Demo** (`FACULTY`) and **Admin Demo** (`ADMIN`) with bcrypt cost 10, matching normal authentication. Both accounts are seeded in one transaction. No schema changes, resets, deletions, or migrations run.

Re-running the seed preserves existing user IDs, names, passwords, roles, and timestamps. If an email already belongs to an account with a different role or password, the seed fails without changing either account. Use its current password or configure another demo email; editing an environment password does not reset an existing account's password. The seed never promotes an existing student.

Open `http://localhost:5173/login` and use either demo email with the corresponding password from your local `.env`. Both use the normal `/auth/login` API and land on `/dashboard`, which displays a workspace based on the authenticated user's actual role. The sidebar displays the role; **Sign out** clears the session token.

| Role | Permissions |
| --- | --- |
| STUDENT | Read documents, use the assistant, manage own conversations |
| FACULTY | Student capabilities plus upload and delete documents |
| ADMIN | Faculty capabilities plus create, list, edit, and delete users and assign roles |

To verify accounts and backend authorization against PostgreSQL:

```bash
cd backend
npm run verify:demo
```

This starts the existing Nest application on a temporary local port, checks database roles and bcrypt hashes, tests seed reruns and conflict handling, logs in both accounts over HTTP, verifies JWT signatures and role claims, and checks protected routes. It uses a signed student-role test JWT for negative authorization checks without changing a student's password or creating a student. Privileged public registration must return `400` and create no user. Tokens, passwords, and response bodies are not printed.

The upload permission check sends no file: faculty/admin reach required-file validation (`400`), while students are rejected by the role guard (`403`). It does not upload a PDF or call Gemini. For a full document-processing check, sign in as faculty and upload a PDF through **Documents** with Poppler and a working Gemini key configured.

For a browser check, sign in as faculty and confirm the role and upload controls appear, and `/admin/users` redirects to `/dashboard`. Sign out, confirm protected routes send you to `/login`, then sign in as admin and open **User management**. As a student, confirm user management and upload controls are unavailable and direct admin navigation redirects to the dashboard.

## API overview

| Method | Route | Access |
| --- | --- | --- |
| `POST` | `/auth/register` | Public; creates student |
| `POST` | `/auth/login` | Public |
| `GET` | `/auth/me` | Authenticated |
| `GET` | `/documents` | Authenticated |
| `GET` | `/documents/:id` | Authenticated |
| `POST` | `/documents/upload` | Faculty, admin |
| `DELETE` | `/documents/:id` | Faculty, admin |
| `GET` | `/chat` | Authenticated; own conversations |
| `GET` | `/chat/:id` | Authenticated; owner only |
| `POST` | `/chat` | Authenticated |
| `POST` | `/chat/:id/messages` | Authenticated; owner only |
| `GET/POST` | `/users` | Admin |
| `GET/PATCH/DELETE` | `/users/:id` | Admin |

## Build and test

For Vercel frontend and Render API/database hosting, see [the deployment guide](docs/DEPLOYMENT.md). Deployment configuration is included in `frontend/vercel.json`, `backend/Dockerfile`, and the root `render.yaml`. Review the paid Render resources before applying the Blueprint.

```bash
cd backend
npm run build
npm test

cd ../frontend
npm run build
```

Do not place database credentials, JWT secrets, or Gemini keys in `VITE_*` variables. Vite variables are included in the browser bundle.
