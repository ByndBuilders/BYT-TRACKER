/**
 * Postgres store test — runs the real server (server/index.mjs) against a real
 * Postgres wire-protocol server (PGlite, in-process) and checks:
 *   - boot creates the schema and seeds cofounders
 *   - auth, team/project/task/report flows work on Postgres
 *   - a second client sees the first client's writes (shared state)
 *   - SSE pushes a snapshot to a connected client on mutation (live sync)
 *   - data survives a full server restart (the JSON-file-on-free-host bug)
 *   - the repo's own API suite (scripts/e2e.mjs) passes against Postgres
 *
 * Run: node scripts/test-pg-e2e.mjs
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

// PGlite is not a project dependency (it would slow every install and the
// Render build). Install it once to run this test:
//   npm i -D @electric-sql/pglite @electric-sql/pglite-socket
let PGlite;
let PGLiteSocketServer;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
  ({ PGLiteSocketServer } = await import('@electric-sql/pglite-socket'));
} catch {
  console.error(
    'test:pg needs a local Postgres to run against:\n' +
    '  npm i -D @electric-sql/pglite @electric-sql/pglite-socket\n' +
    'then re-run: npm run test:pg',
  );
  process.exit(1);
}

const DATA_DIR = '/tmp/bynd-pg-test-data';
const PG_PORT = 55435;
const API_PORT = 8799;
const BASE = `http://127.0.0.1:${API_PORT}`;
const DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
};

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

async function waitForHealth(timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const data = await res.json();
        if (data.ok === true) return data;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('server did not become healthy');
}

function startServer(extraEnv = {}) {
  const child = spawn('node', ['server/index.mjs'], {
    env: {
      ...process.env,
      PORT: String(API_PORT),
      DATABASE_URL,
      SEED_DEMO: '1', // this suite exercises the opt-in demo seed path
      PG_POOL_MAX: '3',
      ALLOWED_ORIGINS: 'https://bynd-track.netlify.app',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => process.stdout.write(`  [api] ${d}`));
  child.stderr.on('data', (d) => process.stdout.write(`  [api:err] ${d}`));
  return child;
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const t = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5000);
    child.on('exit', () => { clearTimeout(t); resolve(); });
  });
}

const db = await PGlite.create({ dataDir: DATA_DIR });
const socketServer = new PGLiteSocketServer({ db, port: PG_PORT, host: '127.0.0.1', maxConnections: 10 });
await socketServer.start();
console.log(`pglite postgres listening on ${PG_PORT}`);

let api = startServer();
let failed = false;
try {
  const health = await waitForHealth();
  check('boot on postgres + /health reports the store', health.db === 'postgres', `db=${health.db} users=${health.users}`);
  check('schema + cofounder seed on first boot', health.users === 3, `users=${health.users}`);

  // ── auth ──
  let r = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-1@startup.com', password: 'demo123' } });
  check('cofounder login from the DB', r.status === 200 && r.data.user?.role === 'ceo');
  const ct = r.data.token;

  const employeeEmail = `priya.${Date.now()}@startup.com`;
  r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Priya Nair', email: employeeEmail, password: 'secret123', department: 'Development', designation: 'Frontend Engineer', role: 'employee' } });
  check('employee signup', r.status === 200 && !!r.data.token, r.data.error || '');
  const ut = r.data.token;
  const uid = r.data.user?.id;

  // ── team + project + task (cofounder) ──
  r = await call('/api/teams', { method: 'POST', token: ct, body: { name: 'Development', description: 'Product engineering', leadId: uid, memberIds: [uid] } });
  check('create team workspace', r.status === 200 && r.data.team?.name === 'Development', r.data.error || '');
  const teamId = r.data.team?.id;

  r = await call('/api/projects', { method: 'POST', token: ct, body: { title: 'Mobile App Revamp', description: 'v2', departmentIds: ['Development'], deadline: '2027-02-01' } });
  check('create project', r.status === 200 && !!r.data.project?.id, r.data.error || '');
  const projectId = r.data.project?.id;

  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Push notification service', description: 'APNs + FCM', department: 'Development', projectId, assigneeIds: [uid], deadline: '2027-01-20', priority: 'high' } });
  check('create task', r.status === 200 && !!r.data.task?.id, r.data.error || '');
  const taskId = r.data.task?.id;

  // ── effort in minutes and the Review category ──
  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Review the release notes', description: 'Read and comment', department: 'Development', assigneeIds: [uid], deadline: '2027-01-22', estimatedHours: 0.5, category: 'Review' } });
  check('a task can be estimated in minutes (0.5 hours)', r.status === 200 && r.data.task?.estimatedHours === 0.5, `est=${r.data.task?.estimatedHours} ${r.data.error || ''}`);
  check('the Review category is accepted', r.data.task?.category === 'Review', `cat=${r.data.task?.category}`);

  // ── priority is cofounder-only ──
  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ut, body: { priority: 'urgent' } });
  check('an employee cannot change a task priority', r.status === 403, `${r.status} ${r.data.error || ''}`);

  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ct, body: { priority: 'urgent' } });
  check('a cofounder can change a task priority', r.status === 200 && r.data.task?.priority === 'urgent', `${r.data.error || ''} pri=${r.data.task?.priority}`);

  // ── only a cofounder closes a task ──
  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ut, body: { status: 'completed' } });
  check('a non-cofounder completing a task sends it to review', r.status === 200 && r.data.task?.status === 'in_review', `${r.data.error || ''} status=${r.data.task?.status}`);

  r = await call('/api/bootstrap', { token: ct });
  check('cofounders are told a task is ready to close', (r.data.notifications || []).some((n) => n.title === 'Task ready to close'));

  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ct, body: { status: 'completed' } });
  check('a cofounder can close the task', r.status === 200 && r.data.task?.status === 'completed', `${r.data.error || ''} status=${r.data.task?.status}`);

  // ── shared state: the employee's own session sees the task ──
  r = await call('/api/bootstrap', { token: ut });
  check('second client sees the task the first client created', (r.data.tasks || []).some((t) => t.id === taskId));
  check('employee got the assignment notification', (r.data.notifications || []).some((n) => n.title === 'New task assigned'));

  // ── live sync over SSE ──
  const sseEvents = [];
  const ac = new AbortController();
  const ssePromise = (async () => {
    const res = await fetch(`${BASE}/events?token=${encodeURIComponent(ut)}`, { signal: ac.signal });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const ev = /^event: (.+)$/m.exec(chunk)?.[1];
          if (ev) sseEvents.push(ev);
        }
      }
    } catch {}
  })();
  await new Promise((r) => setTimeout(r, 700));

  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Realtime check', description: 'sse', department: 'Development', projectId, assigneeIds: [uid], deadline: '2027-01-25' } });
  check('create a second task while the employee is connected', r.status === 200);
  await new Promise((r) => setTimeout(r, 1200));
  ac.abort();
  await ssePromise;
  check('SSE pushed hello + snapshot to the connected employee', sseEvents.includes('hello') && sseEvents.includes('snapshot'), sseEvents.join(','));

  // ── completing always goes through review, cofounders included ──
  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Cofounder own task', department: 'Development', projectId, assigneeIds: [uid], deadline: '2027-02-10' } });
  const ownTaskId = r.data.task?.id;
  r = await call(`/api/tasks/${ownTaskId}`, { method: 'PATCH', token: ct, body: { status: 'completed' } });
  check('a cofounder marking a task complete also sends it to review', r.status === 200 && r.data.task?.status === 'in_review', `status=${r.data.task?.status}`);
  r = await call(`/api/tasks/${ownTaskId}`, { method: 'PATCH', token: ct, body: { status: 'completed' } });
  check('closing it from review is how it becomes completed', r.status === 200 && r.data.task?.status === 'completed', `status=${r.data.task?.status}`);

  // ── a closed task can be sent back for review, and only a cofounder closes it again ──
  r = await call(`/api/tasks/${ownTaskId}`, { method: 'PATCH', token: ut, body: { status: 'completed' } });
  check('an assignee resubmitting a closed task puts it back in review', r.status === 200 && r.data.task?.status === 'in_review', `${r.status} ${r.data.error || ''} status=${r.data.task?.status}`);

  r = await call('/api/bootstrap', { token: ct });
  check('cofounders are told again when a closed task comes back for review', (r.data.notifications || []).filter((n) => n.title === 'Task ready to close').length >= 2);

  r = await call(`/api/tasks/${ownTaskId}`, { method: 'PATCH', token: ut, body: { status: 'completed' } });
  check('resubmitting twice does not close the task on its own', r.status === 200 && r.data.task?.status === 'in_review', `status=${r.data.task?.status}`);

  r = await call(`/api/tasks/${ownTaskId}`, { method: 'PATCH', token: ct, body: { status: 'completed' } });
  check('the cofounder closes the resubmitted task', r.status === 200 && r.data.task?.status === 'completed', `status=${r.data.task?.status}`);

  // ── a sub-task hangs under a task in the same project ──
  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Frontend for the site', department: 'Development', projectId, assigneeIds: [uid], deadline: '2027-02-10', parentTaskId: taskId } });
  check('a task can be created as part of another task', r.status === 200 && r.data.task?.parentTaskId === taskId, `${r.status} ${r.data.error || ''}`);
  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Elsewhere', department: 'Development', projectId: 'proj_nope', assigneeIds: [uid], deadline: '2027-02-10', parentTaskId: taskId } });
  check('a sub-task cannot point at a task from another project', r.status === 400, `${r.status} ${r.data.error || ''}`);

  // ── the email toggle says so when nothing can be sent ──
  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Email me', department: 'Development', projectId, assigneeIds: [uid], deadline: '2027-02-10', emailAssignees: true } });
  check('asking for an email without a mail key reports it was not sent', r.status === 200 && r.data.email?.skipped === 'no_email_configured', JSON.stringify(r.data.email || {}));

  // ── requests raised from a task ──
  r = await call('/api/tickets', { method: 'POST', token: ut, body: { taskId, title: 'Server access for the Sumrun site', details: 'Need SSH on staging', kind: 'access' } });
  check('anyone on the task can raise a request', r.status === 200 && r.data.ticket?.status === 'open' && r.data.ticket?.taskId === taskId, `${r.status} ${r.data.error || ''}`);
  const ticketId = r.data.ticket?.id;
  r = await call('/api/bootstrap', { token: ct });
  check('cofounders are told about the new request', (r.data.tickets || []).some((t) => t.id === ticketId)
    && (r.data.notifications || []).some((n) => n.title === 'New request'));
  r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Outsider', email: `outsider.${Date.now()}@startup.com`, password: 'secret123', department: 'Marketing', designation: 'Marketer', role: 'employee' } });
  const outsiderToken = r.data.token;
  r = await call(`/api/tickets/${ticketId}`, { method: 'PATCH', token: outsiderToken, body: { status: 'resolved' } });
  check('someone outside the task cannot close the request', r.status === 403, `${r.status} ${r.data.error || ''}`);
  r = await call(`/api/tickets/${ticketId}`, { method: 'PATCH', token: ct, body: { status: 'resolved', resolutionNote: 'SSH granted' } });
  check('a cofounder resolves the request', r.status === 200 && r.data.ticket?.status === 'resolved' && r.data.ticket?.resolutionNote === 'SSH granted', `${r.status} ${r.data.error || ''}`);
  r = await call('/api/bootstrap', { token: ut });
  check('the person who raised it hears it was resolved', (r.data.notifications || []).some((n) => n.title === 'Request resolved'));

  // ── tasks added up front, assigned later ──
  r = await call(`/api/projects/${projectId}/tasks`, { method: 'POST', token: ct, body: { titles: ['Research on company', 'UI design', 'Wireframing', 'Testing'] } });
  check('a cofounder can add several tasks to a project at once', r.status === 200 && (r.data.tasks || []).length === 4, `${r.status} ${r.data.error || ''}`);
  const plannedIds = (r.data.tasks || []).map((t) => t.id);
  check('those tasks start unassigned, in the project, due with it', (r.data.tasks || []).every((t) => t.assigneeIds.length === 0 && t.projectId === projectId && t.deadline === '2027-02-01'), JSON.stringify((r.data.tasks || [])[0] || {}));
  check('they take the project department', (r.data.tasks || []).every((t) => t.department === 'Development'));

  // The earlier account was promoted to team lead when the team was created, so this needs
  // a plain employee: a second signup joins as one.
  r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Rohit Shah', email: `rohit.${Date.now()}@startup.com`, password: 'secret123', department: 'Development', designation: 'QA Engineer', role: 'employee' } });
  const plainEmployeeToken = r.data.token;
  r = await call(`/api/projects/${projectId}/tasks`, { method: 'POST', token: plainEmployeeToken, body: { titles: ['Nope'] } });
  check('an employee cannot add project tasks', r.status === 403, `${r.status} ${r.data.error || ''}`);

  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'Unassigned but in a project', department: 'Development', projectId, deadline: '2027-02-20' } });
  check('a task in a project may be created with nobody on it', r.status === 200 && r.data.task?.assigneeIds.length === 0, `${r.status} ${r.data.error || ''}`);
  const unassignedId = r.data.task?.id;

  r = await call('/api/tasks', { method: 'POST', token: ct, body: { title: 'No project, no person', department: 'Development', deadline: '2027-02-20' } });
  check('a task with no project still needs someone on it', r.status === 400, `${r.status} ${r.data.error || ''}`);

  r = await call(`/api/tasks/${unassignedId}`, { method: 'PATCH', token: ct, body: { assigneeIds: [uid] } });
  check('the task can be assigned afterwards', r.status === 200 && r.data.task?.assigneeIds.includes(uid), `${r.status} ${r.data.error || ''}`);
  r = await call('/api/bootstrap', { token: ut });
  check('the person assigned later is told about it', (r.data.notifications || []).some((n) => n.title === 'Task assigned to you'));

  // ── C-suite designations drive the Employees chart ──
  r = await call('/api/users', { method: 'POST', token: ct, body: { name: 'Meera Rao', email: 'meera.cto@bynd.dev', designation: 'CTO', role: 'ceo', password: 'secret123' } });
  check('a cofounder can be added with a C-suite designation', r.status === 200 && r.data.user?.designation === 'CTO' && r.data.user?.role === 'ceo', `${r.status} ${r.data.error || ''}`);
  r = await call('/api/bootstrap', { token: ct });
  check('the CTO is in the directory the leadership chart reads', (r.data.users || []).some((u) => u.designation === 'CTO' && u.role === 'ceo'));

  // The product is called byt tracker; the repo, package and domains keep their names.
  r = await call('/api/auth/login', { method: 'POST', body: { email: 'meera.cto@bynd.dev', password: 'secret123' } });
  const newAccountToken = r.data.token;
  r = await call('/api/bootstrap', { token: newAccountToken });
  check('a new account is welcomed to byt tracker', (r.data.notifications || []).some((n) => n.title === 'Welcome to byt tracker'));

  // ── report flow ──
  r = await call('/api/reports', { method: 'POST', token: ut, body: { workedOn: 'Push notifications', accomplishments: 'Wired APNs', taskIds: [taskId], hoursSpent: 6.5 } });
  check('employee submits a daily report', r.status === 200 && !!r.data.report?.id, r.data.error || '');
  const reportId = r.data.report?.id;

  r = await call('/api/bootstrap', { token: ct });
  check('cofounder sees the report', (r.data.reports || []).some((x) => x.id === reportId));

  r = await call(`/api/reports/${reportId}`, { method: 'PATCH', token: ut, body: { status: 'approved' } });
  check('a non-cofounder cannot approve a report', r.status === 403 && /cofounder/i.test(r.data.error || ''), `${r.status} ${r.data.error || ''}`);

  r = await call(`/api/reports/${reportId}`, { method: 'PATCH', token: ut, body: { status: 'changes_requested', feedback: 'Tighten the summary' } });
  check('a non-cofounder can still request changes', r.status === 200 && r.data.report?.status === 'changes_requested', r.data.error || '');

  // ── resubmitting after changes were requested ──
  r = await call(`/api/users/${uid}`, { method: 'PATCH', token: ut, body: { active: false } });
  check('nobody can deactivate their own account', r.status === 403, `${r.status} ${r.data.error || ''}`);

  r = await call(`/api/reports/${reportId}/resubmit`, { method: 'POST', token: ct, body: { report: { workedOn: 'not mine', accomplishments: 'not mine' } } });
  check('only the author can resubmit a report', r.status === 403, `${r.status} ${r.data.error || ''}`);

  r = await call(`/api/reports/${reportId}/resubmit`, { method: 'POST', token: ut, body: { report: { workedOn: 'Push notifications, tightened', accomplishments: 'Wired APNs and added tests', tomorrowPlan: 'Ship it', hoursSpent: 7 } } });
  check('the author resubmits after changes were requested', r.status === 200 && r.data.report?.status === 'pending', `${r.status} ${r.data.error || ''}`);
  check('the resubmission keeps the new text, stamps the time and counts', r.data.report?.workedOn === 'Push notifications, tightened' && r.data.report?.resubmitCount === 1 && !!r.data.report?.resubmittedAt);
  check('the feedback they were asked to act on stays on the report', r.data.report?.feedback === 'Tighten the summary');

  r = await call('/api/bootstrap', { token: ct });
  check('cofounders are notified when a report comes back', (r.data.reports || []).some((x) => x.id === reportId && x.status === 'pending')
    && (r.data.notifications || []).some((n) => n.title === 'Report resubmitted'));

  r = await call(`/api/reports/${reportId}/resubmit`, { method: 'POST', token: ut, body: { report: { workedOn: 'again', accomplishments: 'again' } } });
  check('a report already waiting for review is not resubmitted twice', r.status === 409, `${r.status} ${r.data.error || ''}`);

  r = await call(`/api/reports/${reportId}`, { method: 'PATCH', token: ct, body: { status: 'approved', feedback: 'Looks good' } });
  check('cofounder approves the report', r.status === 200 && r.data.report?.status === 'approved');

  r = await call(`/api/reports/${reportId}/resubmit`, { method: 'POST', token: ut, body: { report: { workedOn: 'late', accomplishments: 'late' } } });
  check('an approved report cannot be resubmitted', r.status === 409, `${r.status} ${r.data.error || ''}`);

  // ── deleting a report (a throwaway one, the report above has to survive the restart) ──
  r = await call('/api/reports', { method: 'POST', token: ut, body: { workedOn: 'Throwaway test row', accomplishments: 'Nothing', date: '2026-12-01' } });
  const throwawayId = r.data.report?.id;
  r = await call(`/api/reports/${throwawayId}`, { method: 'DELETE', token: plainEmployeeToken });
  check('someone else cannot delete a report', r.status === 403, `${r.status} ${r.data.error || ''}`);
  r = await call(`/api/reports/${throwawayId}`, { method: 'DELETE', token: ct });
  check('a cofounder can delete a report', r.status === 200 && r.data.ok === true, `${r.status} ${r.data.error || ''}`);
  r = await call('/api/bootstrap', { token: ct });
  check('the deleted report is gone', !(r.data.reports || []).some((x) => x.id === throwawayId));

  // ── durability: full restart against the same database ──
  await stopServer(api);
  api = startServer();
  const health2 = await waitForHealth();
  check('restart: schema reload, no re-seed', health2.users >= 4, `users=${health2.users}`);

  r = await call('/api/auth/login', { method: 'POST', body: { email: employeeEmail, password: 'secret123' } });
  check('restart: the employee can still log in (password hash persisted)', r.status === 200, r.data.error || '');
  const ut2 = r.data.token;
  r = await call('/api/bootstrap', { token: ut2 });
  check('restart: task survived', (r.data.tasks || []).some((t) => t.id === taskId));
  check('restart: report survived with approval', (r.data.reports || []).some((x) => x.id === reportId && x.status === 'approved'));
  check('restart: team + project survived', (r.data.teams || []).some((t) => t.id === teamId) && (r.data.projects || []).some((p) => p.id === projectId));
  check('restart: unread state/notifications survived', (r.data.notifications || []).length > 0);

  // ── the repo's own API suite, against Postgres ──
  const e2e = spawn('node', ['scripts/e2e.mjs'], { env: { ...process.env, BASE }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  e2e.stdout.on('data', (d) => { out += d; });
  e2e.stderr.on('data', (d) => { out += d; });
  const code = await new Promise((res) => e2e.on('exit', res));
  const fails = out.split('\n').filter((l) => l.startsWith('FAIL'));
  const passes = out.split('\n').filter((l) => l.startsWith('PASS')).length;
  check(`repo API suite passes on postgres (${passes} checks)`, code === 0 && fails.length === 0, fails.join(' | '));
  if (fails.length) console.log(out);

  // ── empty start: seeding is opt-in, first signup owns the workspace ──
  await stopServer(api);
  await db.exec('truncate users, teams, tasks, projects, reports, notifications, activity_feed, tokens, meta');
  api = startServer({ SEED_DEMO: '0' });
  const freshHealth = await waitForHealth();
  check('no seed by default: a fresh database is empty', freshHealth.users === 0, `users=${freshHealth.users}`);

  let e = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-1@startup.com', password: 'demo123' } });
  check('no demo cofounder exists when seeding is off', e.status === 401 && /No account/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/auth/signup', { method: 'POST', body: { name: 'Vinayak Singh', email: 'owner@example.com', password: 'ownerpass123', department: 'Operations', designation: 'Founder' } });
  check('first signup becomes the workspace owner', e.status === 200 && e.data.user?.role === 'ceo', `role=${e.data.user?.role}`);
  const ownerToken = e.data.token;

  e = await call('/api/auth/signup', { method: 'POST', body: { name: 'Second Person', email: 'second@example.com', password: 'secondpass123', department: 'Design', designation: 'Designer', role: 'employee' } });
  check('second signup joins as a normal member', e.status === 200 && e.data.user?.role === 'employee', `role=${e.data.user?.role}`);
  const secondId = e.data.user?.id;

  e = await call('/api/auth/signup', { method: 'POST', body: { name: 'Second Person', email: 'second@example.com', password: 'secondpass123', department: 'Design', designation: 'Designer' } });
  check('duplicate signup is rejected with a clear message', e.status === 409 && /already exists/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/auth/login', { method: 'POST', body: { email: 'second@example.com', password: 'wrongpass' } });
  check('wrong password gets its own message', e.status === 401 && /Wrong password/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/auth/login', { method: 'POST', body: { email: 'nobody@example.com', password: 'whatever' } });
  check('unknown email gets its own message', e.status === 401 && /No account/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/teams', { method: 'POST', token: ownerToken, body: { name: 'Design', description: 'Design team', leadId: secondId, memberIds: [secondId] } });
  check('owner can set up the workspace on a fresh database', e.status === 200 && e.data.team?.name === 'Design', e.data.error || '');

  e = await call('/api/teams', { method: 'POST', token: ownerToken, body: { name: 'Customer Success', description: 'No lead yet', memberIds: [secondId] } });
  check('a team can be created with no lead', e.status === 200 && e.data.team?.name === 'Customer Success' && !e.data.team?.leadId, `${e.data.error || ''} lead=${e.data.team?.leadId}`);
  check('the members still join a leadless team', Array.isArray(e.data.team?.memberIds) && e.data.team.memberIds.includes(secondId), `members=${JSON.stringify(e.data.team?.memberIds)}`);
  const csTeamId = e.data.team?.id;

  e = await call(`/api/teams/${csTeamId}`, { method: 'PATCH', token: ownerToken, body: { leadId: secondId } });
  check('a lead can be set on a leadless team later', e.status === 200 && e.data.team?.leadId === secondId, e.data.error || '');

  e = await call(`/api/teams/${csTeamId}`, { method: 'PATCH', token: ownerToken, body: { leadId: '' } });
  check('the lead can be cleared again', e.status === 200 && !e.data.team?.leadId, `${e.data.error || ''} lead=${e.data.team?.leadId}`);

  // ── owner creates an account with a password they choose ──
  const newAccount = { name: 'Riya Kapoor', email: 'riya@example.com', designation: 'Cofounder', department: 'Operations', role: 'ceo', password: 'cofounderpass1' };
  e = await call('/api/users', { method: 'POST', token: ownerToken, body: newAccount });
  check('owner creates an account with a set password', e.status === 200 && e.data.user?.role === 'ceo', e.data.error || '');

  e = await call('/api/auth/login', { method: 'POST', body: { email: newAccount.email, password: newAccount.password } });
  check('the new account signs in immediately with that password', e.status === 200 && e.data.user?.role === 'ceo', e.data.error || '');
  const riyaId = e.data.user?.id;
  const riyaOldToken = e.data.token;

  e = await call('/api/users', { method: 'POST', token: ownerToken, body: newAccount });
  check('same email twice is refused with a clear message', e.status === 409 && /already exists/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/users', { method: 'POST', token: ownerToken, body: { ...newAccount, email: 'short@example.com', password: 'short' } });
  check('a password under 6 characters is refused clearly', e.status === 400 && /at least 6 characters/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/users', { method: 'POST', token: ownerToken, body: { name: 'No Department', email: 'nodept@example.com', designation: 'Designer', password: 'nodeptpass1' } });
  check('an account can be created with no department', e.status === 200 && e.data.user?.department === 'Unassigned', `${e.data.error || ''} dept=${e.data.user?.department}`);

  e = await call('/api/auth/login', { method: 'POST', body: { email: 'nodept@example.com', password: 'nodeptpass1' } });
  check('the no-department account can sign in', e.status === 200, e.data.error || '');

  // ── a department that does not exist yet is created from the employee form ──
  e = await call('/api/users', { method: 'POST', token: ownerToken, body: { name: 'Meera Iyer', email: 'meera@example.com', designation: 'Marketing Lead', department: 'Marketing', role: 'team_lead', password: 'meerapass1' } });
  const newDeptTeam = (e.data.snapshot?.teams || []).find(t => t.name === 'Marketing');
  const meeraId = e.data.user?.id;
  check('naming a new department creates its workspace', e.status === 200 && !!newDeptTeam, e.data.error || '');
  check('the person joins the new department', !!newDeptTeam && newDeptTeam.memberIds.includes(e.data.user?.id) && e.data.user?.department === 'Marketing', `dept=${e.data.user?.department}`);
  check('a team lead added into a leadless department becomes its lead', newDeptTeam?.leadId === e.data.user?.id, `lead=${newDeptTeam?.leadId}`);

  e = await call('/api/auth/login', { method: 'POST', body: { email: 'meera@example.com', password: 'meerapass1' } });
  const leadToken = e.data.token;
  e = await call('/api/tasks', { method: 'POST', token: leadToken, body: { title: 'Lead task', department: 'Marketing', assigneeIds: [meeraId], deadline: '2027-01-30', priority: 'urgent' } });
  check('a team lead creating a task gets the default priority', e.status === 200 && e.data.task?.priority === 'medium', `pri=${e.data.task?.priority} ${e.data.error || ''}`);

  e = await call('/api/users', { method: 'POST', token: ownerToken, body: { name: 'Second Marketing', email: 'meera2@example.com', designation: 'Designer', department: 'Marketing', password: 'meerapass2' } });  const marketingTeams = (e.data.snapshot?.teams || []).filter(t => t.name === 'Marketing');
  check('an existing department is reused, not duplicated', e.status === 200 && marketingTeams.length === 1 && marketingTeams[0]?.memberIds?.length === 2, `count=${marketingTeams.length} members=${marketingTeams[0]?.memberIds?.length}`);

  e = await call('/api/auth/login', { method: 'POST', body: { email: 'second@example.com', password: 'secondpass123' } });
  const memberToken = e.data.token;
  e = await call('/api/users', { method: 'POST', token: memberToken, body: { ...newAccount, email: 'sneaky@example.com' } });
  check('a non-owner cannot create accounts', e.status === 403, e.data.error || '');

  // ── owner resets a password on an existing account ──
  e = await call(`/api/users/${riyaId}/password`, { method: 'POST', token: ownerToken, body: { password: 'resetpass456' } });
  check('owner can reset an existing password', e.status === 200 && e.data.ok === true, e.data.error || '');

  e = await call('/api/auth/login', { method: 'POST', body: { email: newAccount.email, password: newAccount.password } });
  check('the old password stops working after a reset', e.status === 401, `${e.status} ${e.data.error || ''}`);

  e = await call('/api/auth/login', { method: 'POST', body: { email: newAccount.email, password: 'resetpass456' } });
  check('the reset password signs in straight away', e.status === 200, e.data.error || '');

  e = await call('/api/bootstrap', { token: riyaOldToken });
  check('sessions opened with the old password are ended', e.status === 401, `${e.status}`);

  e = await call(`/api/users/${riyaId}/password`, { method: 'POST', token: memberToken, body: { password: 'whatever123' } });
  check('a non-owner cannot reset a password', e.status === 403, e.data.error || '');

  e = await call(`/api/users/${riyaId}/password`, { method: 'POST', token: ownerToken, body: { password: 'short' } });
  check('a reset password under 6 characters is refused clearly', e.status === 400 && /at least 6 characters/i.test(e.data.error || ''), e.data.error || '');

  e = await call('/api/auth/login', { method: 'POST', body: { email: 'owner@example.com', password: 'ownerpass123' } });
  check('real owner login works', e.status === 200 && e.data.user?.role === 'ceo');
} catch (err) {
  failed = true;
  console.error('harness error:', err);
} finally {
  await stopServer(api);
  await socketServer.stop();
  await db.close();
}

const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
if (bad.length || failed) {
  console.log('FAILED:', bad.map((b) => b.name).join('; '));
  process.exitCode = 1;
} else if (process.env.KEEP_PG_DATA !== '1') {
  rmSync(DATA_DIR, { recursive: true, force: true });
}
