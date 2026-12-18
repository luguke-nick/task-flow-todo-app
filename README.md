# TaskFlow — Full-Stack Multi-User To-Do List Application

TaskFlow is a responsive, multi-user to-do list web application with server-side persistence, secure session authentication, strict per-user data isolation, and productivity features including due dates, overdue highlighting, drag-and-drop reordering, status filters, dark mode, and full keyboard accessibility.

## Live Demo
- **App URL: ** https://taskflow-todo-app-h33r.onrender.com
- **Demo / Sign-in:** Use the seeded demo user or use the credentials : Email. atf-test@example.com
                      Password.  AtfReview2026!
to create, update, and manage tasks.


## What Was Built

### Core Features
- **Authentication & Sessions**
  - Sign up with email, optional display name, and password (`scrypt` salted password hashing; never stored in plain text).
  - Log in and log out with `HttpOnly`, `SameSite=Lax` (and `Secure` in production) session cookies backed by a server-side `sessions` table.
  - Sessions persist across page refreshes until explicit logout or expiration (7 days default).
  - Signed-out visitors cannot view or reach list data and are automatically routed to the login screen; all `/api/lists` and `/api/items` endpoints enforce server-side authentication (`401`).
  - Clear field-level and form-level error messages for empty fields, invalid email formats, short passwords, wrong credentials, and duplicate accounts.
  - Email password reset with single-use, hashed tokens that expire after 30 minutes.
- **Lists Management**
  - Create new lists, rename lists inline, and delete lists with an accessible confirmation dialog.
  - Each list displays its live open-item count in the sidebar and header.
  - Strict row-level authorization ensures users see and modify only their own lists and items (`404` returned on cross-user IDs).
- **Task Items**
  - Add tasks, edit task text and due dates inline, toggle done/not done, and delete tasks.
  - Completed items are visually struck through, muted, and grouped below open items.
- **Stretch Features Included**
  - **Due dates & overdue highlighting** (`Overdue`, `Today`, `Tomorrow`, formatted dates).
  - **Drag-and-drop reordering** plus keyboard-accessible Move Up / Move Down controls.
  - **Filter tabs** (`All`, `Open`, `Done`) and **Clear completed** action.
  - **Dark mode** toggle persisted to `localStorage` with system preference fallback.
  - **Accessibility**: semantic landmarks, ARIA roles (`dialog`, `tablist`, `checkbox`, `alert`), focus management, and keyboard navigation (`Enter` / `Escape`).
  - **Automated test suite + GitHub Actions CI** (`.github/workflows/ci.yml`).

---

## Tech Stack & Hosting

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js (`>=22.5`), Express, TypeScript, Zod validation, Helmet, Express Rate Limit
- **Database:** Dual-dialect adapter supporting **PostgreSQL** (`pg`) in production when `DATABASE_URL` is configured, and built-in **SQLite** (`node:sqlite`) locally with zero external setup
- **Testing:** Vitest, Supertest, React Testing Library
- **Hosting / Deployment Ready:** Includes `render.yaml` (Render Web Service + Managed PostgreSQL) and `Dockerfile` (works on Render, Railway, Fly.io, or any container host over HTTPS)

---

## Test Account (Pre-Seeded)

When `SEED_DEMO_USER` is enabled (the default), the server automatically seeds a demo account on first startup with sample lists and a mix of done, open, and overdue tasks:

- **Email:** `demo@taskflow.app`
- **Password:** `DemoPass123!`

You can also click **"Fill demo account (demo@taskflow.app)"** on the login page, or sign up with a brand-new account.

---

## Running Locally

### Prerequisites
- **Node.js** `22.5.0` or newer (tested on Node `26.x`)
- **npm** `10+`

### 1. Install dependencies
```bash
npm run install:all
```

### 2. Configure environment (optional for local dev)
Copy `.env.example` to `.env` if you want to customize settings. By default, local development works out of the box using a local SQLite database at `./data/taskflow.db`:
```bash
cp .env.example .env
```

### 3. Start the development servers
Runs the Express API (`http://localhost:4000`) and Vite React dev server (`http://localhost:5173`) concurrently:
```bash
npm run dev
```
Open **http://localhost:5173** in your browser.

### 4. Run tests & typecheck
```bash
npm run typecheck
npm test
```

Password reset links are logged to the server console in development when `RESEND_API_KEY` is unset. Set `APP_URL`, `RESEND_API_KEY`, and `EMAIL_FROM` to deliver reset emails through Resend; the API always returns a generic response to avoid disclosing whether an email is registered.

### 5. Build and run in production mode locally
```bash
npm run build
npm start
```
The Express server serves both `/api/*` and the compiled frontend bundle from `client/dist` on `http://localhost:4000`.

---

## Deploying to Public HTTPS Hosting

### Option A: Render (One-Click Blueprint via `render.yaml`)
1. Push this repository to GitHub/GitLab.
2. In Render, choose **New + -> Blueprint** and connect your repository.
3. Render automatically provisions the Node web service and free PostgreSQL database using `render.yaml`, generates `SESSION_SECRET`, builds the app, and serves it over HTTPS.

### Option B: Railway / Fly.io / Docker VM
1. Set environment variables:
   - `NODE_ENV=production`
   - `SESSION_SECRET=<64-char random hex>`
   - `DATABASE_URL=<your PostgreSQL connection string>` (or mount a persistent volume at `/app/data` and set `SQLITE_PATH=/app/data/taskflow.db`)
   - `SEED_DEMO_USER=true`
2. Deploy using the included `Dockerfile` or `npm run install:all && npm run build` + `npm start`.

---

## Known Issues & Notes
- OAuth social sign-in is not configured in this build.
- On free hosting tiers (e.g., Render Free), the instance may cold-start in ~15–30 seconds after periods of inactivity.
- If running behind a custom reverse proxy, ensure `X-Forwarded-Proto: https` is forwarded (`trust proxy` is enabled on Express so `Secure` session cookies work properly).
