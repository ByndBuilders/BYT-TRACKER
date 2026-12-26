# bynd-tracker

A realtime, full-stack-lite internal operating system for startup team management and daily work tracking — cofounders, team leads, and employees, with live notifications everywhere.

## Architecture

- **Frontend** — React 18 + TypeScript + Vite + Tailwind CSS, Recharts, Lucide, HTML5 drag-and-drop Kanban.
- **Realtime server** — `server/index.mjs`, Node built-ins only (http, fs, crypto). No extra npm dependencies.
  - Auth: sign-up + sign-in with scrypt-hashed passwords and bearer tokens.
  - Persistence: JSON file at `server/db.json` (auto-created).
  - Mutations: tasks, projects, daily reports, teams/workspaces, users, notifications — with server-side permission checks (who may create/edit/review what).
  - Realtime: Server-Sent Events at `/events`. Every mutation broadcasts a `snapshot` event so all signed-in clients refresh instantly, plus targeted `notification` events that pop live toasts.
- **Vite dev proxy** — `/api` and `/events` forward to `http://localhost:8787`, so the SPA stays same-origin.

## Run it

```bash
npm install
npm run dev        # starts BOTH the realtime server (:8787) and the web app (:5173)
```

Open http://localhost:5173.

Separate processes if you prefer:

```bash
npm run server      # realtime API + SSE
npm run dev:web     # Vite dev server only
```

## Accounts

Nothing is seeded by default. A fresh database starts empty, and **the first account created from the sign-up screen becomes the workspace owner (cofounder)** — full super-admin access to every team, project, task, report and submission. Everyone after that signs up as a Team Member or Team Lead.

Sign-up asks for name, email, password, team/department and designation, and signs you straight in. Passwords are never stored in plaintext (scrypt + per-user salt). There is no password-reset flow: an owner or cofounder creates the account.

**Demo seed (opt-in):** set `SEED_DEMO=1` before starting the server to put three demo cofounders on an empty database — cofounder-1@startup.com, cofounder-2@startup.com, cofounder-3@startup.com, all with password `demo123`. It only ever runs when the database has no users, and it is off unless you ask for it.

Owners create team workspaces (Workspace Management), invite people by having them sign up, create cross-team projects, and assign tasks; everyone else submits daily work reports with evidence, and reviews/approvals flow back as live notifications.

## Realtime behavior

- Task created/moved/priority or deadline changed → assignees get an instant toast + unread badge, dashboards update everywhere without refresh.
- Daily report submitted → cofounders and the team's lead are notified live.
- Report approved / changes requested → the employee is notified live, with the reviewer's feedback.
- Comments and @first-name mentions in project discussions notify the mentioned members.
- Workspace/project membership changes notify affected members.
- The sidebar shows a live connection indicator (green when SSE is connected, amber while reconnecting).

## Privacy model (enforced client-side and re-checked server-side on mutations)

- Employees see only their own tasks/reports, their department workspace, and shared projects.
- Team leads see their department plus projects they participate in.
- Cofounders see everything.
- Cross-team collaborators see the shared project only — never another department's private dashboard.

## Notes

- Evidence uploads remain browser-local previews/URLs (no binary storage server-side).
- Sessions are bearer tokens persisted server-side; the browser stores only the token.
- Metrics are activity/workload signals, not productivity judgments.
