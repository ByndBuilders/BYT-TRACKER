// End-to-end API check for the realtime server. Run: node scripts/e2e.mjs
const B = process.env.BASE || 'http://localhost:8787';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(B + path, {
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

const main = async () => {
  // 1. unauthenticated bootstrap rejected
  let r = await call('/api/bootstrap');
  check('bootstrap requires auth', r.status === 401);

  // 2. cofounder login
  r = await call('/api/auth/login', { method: 'POST', body: { email: 'cofounder-1@startup.com', password: 'demo123' } });
  check('cofounder login', r.status === 200 && r.data.user?.role === 'ceo');
  const ct = r.data.token;

  // 3. signup new employee
  const email = `emp${Date.now()}@startup.com`;
  r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Test Employee', email, password: 'secret123', department: 'Development', designation: 'Engineer', role: 'employee' } });
  check('employee signup + auto-login', r.status === 200 && r.data.token);
  const ut = r.data.token;
  const uid = r.data.user.id;
  check('signup returns cofounder-style super admin? (should be employee)', r.data.user.role === 'employee');

  // 4. duplicate signup rejected
  r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Dup', email, password: 'secret123', department: 'Development', designation: 'X', role: 'employee' } });
  check('duplicate signup rejected', r.status === 409);

  // 5. employee cannot create tasks
  r = await call('/api/tasks', { method: 'POST', token: ut, body: { title: 'x', deadline: '2026-12-30', department: 'Development', assigneeIds: [uid] } });
  check('employee task creation denied', r.status === 403);

  // 6. cofounder creates workspace (promotes employee to lead)
  r = await call('/api/teams', { method: 'POST', token: ct, body: { name: `Dev ${Date.now() % 1000}`, description: 'Engineering.', leadId: uid, memberIds: [uid] } });
  check('cofounder creates team', r.status === 200 && r.data.team?.memberIds?.includes(uid));
  const teamId = r.data.team?.id;

  // 7. signup employee (now lead) can create a task in their department
  const dept = r.data.team.name;
  r = await call('/api/tasks', { method: 'POST', token: ut, body: { title: 'Lead-created task', deadline: '2026-12-30', department: dept, assigneeIds: [uid], priority: 'high' } });
  check('team lead creates task', r.status === 200, r.data.task?.id || r.data.error);
  const taskId = r.data.task?.id;

  // 8. lead cannot edit other department task fields? (same dept ok) — employee restriction:
  //    create second employee in same dept for restriction test
  const email2 = `emp2${Date.now()}@startup.com`;
  r = await call('/api/auth/signup', { method: 'POST', body: { name: 'Second Employee', email: email2, password: 'secret123', department: dept, designation: 'Engineer', role: 'employee' } });
  const ut2 = r.data.token; const uid2 = r.data.user.id;
  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ut2, body: { deadline: '2027-03-01' } });
  check('employee cannot change deadline', r.status === 403);
  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ut2, body: { status: 'in_progress' } });
  check('non-assignee cannot change status', r.status === 403);

  // 9. cofounder assigns task to second employee, then status change allowed
  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ct, body: { assigneeIds: [uid, uid2] } });
  check('cofounder reassigns task', r.status === 200);
  r = await call(`/api/tasks/${taskId}`, { method: 'PATCH', token: ut2, body: { status: 'in_progress' } });
  check('assignee updates status', r.status === 200 && r.data.task.status === 'in_progress');

  // 10. comments + notifications
  r = await call(`/api/tasks/${taskId}/comments`, { method: 'POST', token: ut2, body: { content: 'Started work Test' } });
  check('task comment added', r.status === 200);

  // 11. daily report submit + review + employee notification
  r = await call('/api/reports', { method: 'POST', token: ut2, body: { report: { workedOn: 'Auth endpoints', accomplishments: 'Shipped refresh tokens', tomorrowPlan: 'Rate limiting', hoursSpent: 7, taskIds: [taskId], evidences: [{ id: 'ev1', type: 'github', name: 'PR 12', url: 'https://github.com/x/y/pull/12' }] } } });
  check('report submitted', r.status === 200);
  const reportId = r.data.report?.id;
  r = await call(`/api/reports/${reportId}`, { method: 'PATCH', token: ut, body: { status: 'approved', feedback: 'Nice work' } });
  check('team lead cannot approve a report', r.status === 403 && /cofounder/i.test(r.data.error || ''), `${r.status} ${r.data.error || ''}`);
  r = await call(`/api/reports/${reportId}`, { method: 'PATCH', token: ct, body: { status: 'approved', feedback: 'Nice work' } });
  check('cofounder approves report', r.status === 200 && r.data.report.status === 'approved', r.data.error || '');
  r = await call('/api/bootstrap', { token: ut2 });
  const notif = r.data.notifications?.find(n => n.type === 'work_approved');
  check('employee received approval notification', !!notif);

  // 12. notifications read endpoint
  r = await call('/api/notifications/read', { method: 'POST', token: ut2, body: { all: true } });
  check('mark-all read', r.status === 200 && r.data.snapshot.notifications.every(n => n.read));

  // 13. cross-team project scoping: employee sees project (member) but cannot PATCH it
  r = await call('/api/projects', { method: 'POST', token: ct, body: { title: 'Shared Launch', departmentIds: [dept], deadline: '2027-01-31' } });
  const projId = r.data.project?.id;
  r = await call(`/api/projects/${projId}`, { method: 'PATCH', token: ut2, body: { title: 'Hacked' } });
  check('employee cannot edit project', r.status === 403);
  r = await call(`/api/projects/${projId}/discussions`, { method: 'POST', token: ut2, body: { content: 'Hello team' } });
  check('project member posts discussion', r.status === 200);

  // 14. team rename cascades department labels
  r = await call(`/api/teams/${teamId}`, { method: 'PATCH', token: ct, body: { name: `Renamed ${Date.now() % 1000}` } });
  const renamed = r.data.snapshot.teams.find(t => t.id === teamId)?.name;
  const userDept = r.data.snapshot.users.find(u => u.id === uid)?.department;
  check('team rename cascades to members', r.status === 200 && renamed === userDept);

  // 15. /api/me restores session
  r = await call('/api/me', { token: ut2 });
  check('session restore via /api/me', r.status === 200 && r.data.user?.email === email2);

  // 16. passwords never leak
  const leaks = JSON.stringify(r.data.snapshot.users[0] || {}).match(/"salt"|"hash"/);
  check('sanitized users (no hashes)', !leaks);

  const failed = results.filter(x => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  process.exit(failed.length ? 1 : 0);
};

main().catch(err => { console.error('E2E crashed:', err); process.exit(1); });
