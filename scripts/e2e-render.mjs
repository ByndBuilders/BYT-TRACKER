/**
 * Full live E2E test against the Render server.
 * Run: node scripts/e2e-render.mjs
 */
const BASE = process.env.BASE || 'https://bynd-track.onrender.com';
const ORIGIN = 'https://bynd-track.netlify.app';

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

const call = async (path, { method = 'GET', token, body, origin = ORIGIN } = {}) => {
  const headers = { 'Content-Type': 'application/json', Origin: origin };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch {}
  return { status: res.status, data, headers: res.headers };
};

const ts = Date.now();

// 1 — health
let r = await fetch(`${BASE}/health`).then(r => r.json());
check('Server health', r.ok === true, `users=${r.users} uptime=${Math.round(r.uptime)}s`);

// 2 — CORS preflight
const pre = await fetch(`${BASE}/api/auth/login`, {
  method: 'OPTIONS',
  headers: {
    Origin: ORIGIN,
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'Content-Type,Authorization',
  },
});
check('CORS preflight', pre.status === 204 && !!pre.headers.get('access-control-allow-origin'),
  `allow-origin=${pre.headers.get('access-control-allow-origin')}`);

// 3 — CF1 login
r = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-1@startup.com', password: 'demo123' } });
check('CF1 login', r.status === 200 && r.data.user?.role === 'ceo', r.data.user?.name);
const ct = r.data.token;

// 4 — CF2 login
r = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-2@startup.com', password: 'demo123' } });
check('CF2 login', r.status === 200 && r.data.user?.name === 'Diya Kapoor');

// 5 — CF3 login
r = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-3@startup.com', password: 'demo123' } });
check('CF3 login', r.status === 200 && r.data.user?.name === 'Kabir Nair');

// 6 — Wrong password
r = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-1@startup.com', password: 'WRONG' } });
check('Wrong password rejected', r.status === 401, r.data.error);

// 7 — Short password
r = await call('/api/auth/signup', { method: 'POST', body: { name: 'X', email: `x${ts}@x.com`, password: 'ab', department: 'X', designation: 'X', role: 'employee' } });
check('Short password rejected', r.status === 400);

// 8 — Invalid email
r = await call('/api/auth/signup', { method: 'POST', body: { name: 'X', email: 'notanemail', password: 'validpass', department: 'X', designation: 'X', role: 'employee' } });
check('Invalid email rejected', r.status === 400);

// 9 — Signup new employee
const email = `live_${ts}@startup.com`;
r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Live Tester', email, password: 'testpass123', department: 'Engineering', designation: 'Engineer', role: 'employee' } });
check('Signup new user', r.status === 200 && r.data.user?.role === 'employee', r.data.error || r.data.user?.name);
const ut = r.data.token;
const uid = r.data.user?.id;

// 10 — Duplicate signup blocked
r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Dup', email, password: 'testpass123', department: 'X', designation: 'X', role: 'employee' } });
check('Duplicate signup blocked (409)', r.status === 409, r.data.error);

// 11 — Bootstrap shows shared state
r = await call('/api/bootstrap', { token: ut });
check('Bootstrap returns shared state', r.status === 200 && Array.isArray(r.data.users), `users=${r.data.users?.length}`);

// 12 — Employee cannot create tasks
r = await call('/api/tasks', { method: 'POST', token: ut, body: { title: 'x', deadline: '2027-01-01', department: 'Engineering', assigneeIds: [uid] } });
check('Employee task-creation denied', r.status === 403, r.data.error);

// 13 — Create team (cofounder)
r = await call('/api/teams', { method: 'POST', token: ct, body: { name: `Eng_${ts}`, description: 'Engineering team', leadId: uid, memberIds: [uid] } });
check('Cofounder creates team', r.status === 200, r.data.error || r.data.team?.name);
const tid = r.data.team?.id;
const deptName = r.data.team?.name;

// 14 — Team lead creates task
r = await call('/api/tasks', { method: 'POST', token: ut, body: { title: 'Build auth service', deadline: '2027-06-01', department: deptName, assigneeIds: [uid], priority: 'high' } });
check('Team lead creates task', r.status === 200, r.data.error || r.data.task?.id);
const tkid = r.data.task?.id;

// 15 — Non-assignee cannot change deadline
const email2 = `live2_${ts}@startup.com`;
r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Second User', email: email2, password: 'pass123456', department: deptName, designation: 'Dev', role: 'employee' } });
const ut2 = r.data.token; const uid2 = r.data.user?.id;
r = await call(`/api/tasks/${tkid}`, { method: 'PATCH', token: ut2, body: { deadline: '2029-01-01' } });
check('Non-assignee deadline change denied', r.status === 403);

// 16 — Cofounder assigns task to uid2
r = await call(`/api/tasks/${tkid}`, { method: 'PATCH', token: ct, body: { assigneeIds: [uid, uid2] } });
check('Cofounder reassigns task', r.status === 200);

// 17 — Assignee updates status
r = await call(`/api/tasks/${tkid}`, { method: 'PATCH', token: ut2, body: { status: 'in_progress' } });
check('Assignee updates status', r.status === 200 && r.data.task?.status === 'in_progress');

// 18 — Task comment
r = await call(`/api/tasks/${tkid}/comments`, { method: 'POST', token: ut2, body: { content: 'Starting today!' } });
check('Task comment posted', r.status === 200 && r.data.task?.comments?.length > 0);

// 19 — Comment notification
r = await call('/api/bootstrap', { token: ut });
check('Comment notification received', !!r.data.notifications?.find(n => n.type === 'new_comment'));

// 20 — Submit daily report
r = await call('/api/reports', { method: 'POST', token: ut2, body: { report: { workedOn: 'Auth service', accomplishments: 'Done tokens', tomorrowPlan: 'Rate limiting', hoursSpent: 7, taskIds: [tkid], evidences: [{ id: 'ev1', type: 'github', name: 'PR #12', url: 'https://github.com/x/y/pull/12' }] } } });
check('Daily report submitted', r.status === 200, r.data.report?.id);
const rpid = r.data.report?.id;

// 21 — Cofounder notified of report
r = await call('/api/bootstrap', { token: ct });
check('Cofounder notified of report', !!r.data.notifications?.find(n => n.type === 'report_submitted'));

// 22 — Approve report
r = await call(`/api/reports/${rpid}`, { method: 'PATCH', token: ut, body: { status: 'approved', feedback: 'Great work!' } });
check('Team lead approves report', r.status === 200 && r.data.report?.status === 'approved');

// 23 — Approval notification
r = await call('/api/bootstrap', { token: ut2 });
check('Employee notified of approval', !!r.data.notifications?.find(n => n.type === 'work_approved'));

// 24 — Mark all read
r = await call('/api/notifications/read', { method: 'POST', token: ut2, body: { all: true } });
check('Mark all notifications read', r.status === 200 && r.data.snapshot?.notifications?.every(n => n.read));

// 25 — Create cross-team project
r = await call('/api/projects', { method: 'POST', token: ct, body: { title: 'Website Launch', departmentIds: [deptName], deadline: '2027-12-01' } });
check('Cofounder creates project', r.status === 200, r.data.project?.id);
const pid = r.data.project?.id;

// 26 — Employee cannot edit project
r = await call(`/api/projects/${pid}`, { method: 'PATCH', token: ut2, body: { title: 'Hacked' } });
check('Employee cannot edit project', r.status === 403);

// 27 — Member posts discussion
r = await call(`/api/projects/${pid}/discussions`, { method: 'POST', token: ut2, body: { content: 'Hello team!' } });
check('Project discussion posted', r.status === 200 && r.data.project?.discussions?.length > 0);

// 28 — No password hashes in payload
r = await call('/api/bootstrap', { token: ct });
const userPayload = JSON.stringify(r.data.users?.[0] || {});
check('No password hashes in user payload', !userPayload.includes('"salt"') && !userPayload.includes('"hash"'));

// 29 — SSE connects
const sseUrl = `${BASE}/events?token=${encodeURIComponent(ct)}`;
const sseOk = await new Promise(resolve => {
  const ctrl = new AbortController();
  fetch(sseUrl, { signal: ctrl.signal, headers: { Origin: ORIGIN } })
    .then(async res => {
      const reader = res.body?.getReader();
      if (!reader) return resolve(false);
      const { value } = await reader.read();
      const text = new TextDecoder().decode(value);
      ctrl.abort();
      resolve(text.includes('event: hello'));
    }).catch(() => resolve(false));
  setTimeout(() => { ctrl.abort(); resolve(false); }, 5000);
});
check('SSE realtime stream works', sseOk);

// 30 — Logout invalidates token
r = await call('/api/auth/logout', { method: 'POST', token: ut2, body: {} });
r = await call('/api/bootstrap', { token: ut2 });
check('Token invalid after logout', r.status === 401);

// 31 — Session restore
r = await call('/api/me', { token: ct });
check('Session restore via /api/me', r.status === 200 && r.data.user?.role === 'ceo');

// 32 — Shared data: cofounder sees all new users
r = await call('/api/bootstrap', { token: ct });
check('Shared state: cofounder sees all users', r.data.users?.length >= 5);

const passed = results.filter(x => x.ok).length;
const failed = results.filter(x => !x.ok);
console.log(`\n${'='.repeat(40)}`);
console.log(`PASSED: ${passed} / ${results.length}`);
if (failed.length) {
  console.log(`FAILED: ${failed.map(x => x.name).join(', ')}`);
  process.exit(1);
} else {
  console.log('ALL CHECKS PASSED ✅  — Safe to share with your team.');
}
