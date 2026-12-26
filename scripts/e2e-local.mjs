/**
 * E2E test suite for the localStorage backend (localDb.ts).
 * Runs in Node 22 by importing and calling localApiCall directly.
 * Simulates the full Netlify deployment flow.
 */

// We need to shim localStorage for Node
const store = {};
const localStorage = {
  getItem: k => store[k] ?? null,
  setItem: (k, v) => { store[k] = v; },
  removeItem: k => { delete store[k]; },
};
global.localStorage = localStorage;

// Import via dynamic import after shim is set up
const { localApiCall } = await import('../src/lib/localDb.ts').catch(async () => {
  // localDb.ts uses TypeScript — transpile on the fly with esbuild if available
  const { execSync } = await import('node:child_process');
  execSync('node_modules/.bin/esbuild src/lib/localDb.ts --bundle=false --format=esm --out-dir=dist/tmp --platform=node', { cwd: process.cwd() });
  return import('../dist/tmp/localDb.js');
});

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};
const call = (path, method = 'GET', body = {}, token = null) => localApiCall(path, method, body, token);

// 1. Bootstrap without token → 401
let r = call('/api/bootstrap');
check('bootstrap requires auth', r.status === 401);

// 2. Cofounder login with correct creds
r = call('/api/auth/login', 'POST', { email: 'cofounder-1@startup.com', password: 'demo123' });
check('cofounder-1 login', r.status === 200 && r.data.user?.role === 'ceo', r.data.error || r.data.user?.name);
const ct = r.data.token;

// 3. Cofounder-2 and cofounder-3 also work
r = call('/api/auth/login', 'POST', { email: 'cofounder-2@startup.com', password: 'demo123' });
check('cofounder-2 login', r.status === 200 && r.data.user?.name === 'Diya Kapoor');
r = call('/api/auth/login', 'POST', { email: 'cofounder-3@startup.com', password: 'demo123' });
check('cofounder-3 login', r.status === 200 && r.data.user?.name === 'Kabir Nair');

// 4. Wrong password rejected
r = call('/api/auth/login', 'POST', { email: 'cofounder-1@startup.com', password: 'wrongpass' });
check('wrong password rejected', r.status === 401);

// 5. Sign up new employee
const email = `emp${Date.now()}@startup.com`;
r = call('/api/auth/signup', 'POST', { name: 'Priya Nair', email, password: 'secure123', department: 'Development', designation: 'Frontend Engineer', role: 'employee' });
check('employee signup', r.status === 200 && r.data.user?.role === 'employee', r.data.error || r.data.user?.name);
const ut = r.data.token;
const uid = r.data.user?.id;

// 6. Duplicate email rejected
r = call('/api/auth/signup', 'POST', { name: 'Dup', email, password: 'secure123', department: 'Dev', designation: 'X', role: 'employee' });
check('duplicate signup rejected', r.status === 409);

// 7. Short password rejected
r = call('/api/auth/signup', 'POST', { name: 'X', email: 'x@x.com', password: '12', department: 'Dev', designation: 'X', role: 'employee' });
check('short password rejected', r.status === 400);

// 8. Invalid email rejected
r = call('/api/auth/signup', 'POST', { name: 'X', email: 'notanemail', password: 'validpass', department: 'Dev', designation: 'X', role: 'employee' });
check('invalid email rejected', r.status === 400);

// 9. Employee cannot create tasks
r = call('/api/tasks', 'POST', { title: 'hack', deadline: '2027-01-01', department: 'Development', assigneeIds: [uid] }, ut);
check('employee task-creation denied', r.status === 403);

// 10. Create a team
r = call('/api/teams', 'POST', { name: 'Development', description: 'Builds products.', leadId: uid, memberIds: [uid] }, ct);
check('cofounder creates team', r.status === 200 && r.data.team?.name === 'Development');
const tid = r.data.team?.id;

// 11. Duplicate team rejected
r = call('/api/teams', 'POST', { name: 'Development', description: 'Dup.', leadId: uid }, ct);
check('duplicate team rejected', r.status === 409);

// 12. Signup user gets notified of new workspace
r = call('/api/bootstrap', 'GET', {}, ut);
const workspaceNotif = r.data.notifications?.find(n => n.type === 'added_to_project');
check('signup user notified of workspace', !!workspaceNotif);

// 13. Team lead can now create a task
r = call('/api/tasks', 'POST', { title: 'Build auth service', deadline: '2027-01-10', department: 'Development', assigneeIds: [uid], priority: 'urgent' }, ut);
check('team lead creates task', r.status === 200, r.data.error || r.data.task?.id);
const taskId = r.data.task?.id;

// 14. Create second employee (assignee for restriction tests)
const email2 = `emp2${Date.now()}@startup.com`;
r = call('/api/auth/signup', 'POST', { name: 'Karan Singh', email: email2, password: 'secure456', department: 'Development', designation: 'Backend Eng', role: 'employee' });
const ut2 = r.data.token; const uid2 = r.data.user?.id;

// 15. Non-assignee cannot change deadline
r = call(`/api/tasks/${taskId}`, 'PATCH', { deadline: '2027-03-01' }, ut2);
check('non-assignee deadline change denied', r.status === 403);

// 16. Non-assignee cannot change status
r = call(`/api/tasks/${taskId}`, 'PATCH', { status: 'in_progress' }, ut2);
check('non-assignee status change denied', r.status === 403);

// 17. Cofounder assigns task to uid2
r = call(`/api/tasks/${taskId}`, 'PATCH', { assigneeIds: [uid, uid2] }, ct);
check('cofounder reassigns task', r.status === 200);

// 18. Now uid2 (assignee) can update status
r = call(`/api/tasks/${taskId}`, 'PATCH', { status: 'in_progress' }, ut2);
check('assignee updates status', r.status === 200 && r.data.task?.status === 'in_progress');

// 19. Assignee still cannot change deadline
r = call(`/api/tasks/${taskId}`, 'PATCH', { deadline: '2028-01-01' }, ut2);
check('assignee deadline change denied', r.status === 403);

// 20. Task comment
r = call(`/api/tasks/${taskId}/comments`, 'POST', { content: 'Starting today!' }, ut2);
check('comment added', r.status === 200 && r.data.task?.comments?.length > 0);

// 21. Comment notified to other assignee
r = call('/api/bootstrap', 'GET', {}, ut);
const commentNotif = r.data.notifications?.find(n => n.type === 'new_comment');
check('comment notification sent', !!commentNotif);

// 22. Submit daily report
r = call('/api/reports', 'POST', { report: { workedOn: 'Auth service implementation', accomplishments: 'Token refresh done', tomorrowPlan: 'Rate limiting', hoursSpent: 7, taskIds: [taskId], evidences: [{ id: 'ev1', type: 'github', name: 'PR #12', url: 'https://github.com/x/y/pull/12' }] } }, ut2);
check('daily report submitted', r.status === 200 && r.data.report?.id);
const reportId = r.data.report?.id;

// 23. Cofounder gets notified of report submission
r = call('/api/bootstrap', 'GET', {}, ct);
const reportNotif = r.data.notifications?.find(n => n.type === 'report_submitted');
check('cofounder notified of report', !!reportNotif);

// 24. Approval flows down: a team lead cannot approve, only a cofounder can
r = call(`/api/reports/${reportId}`, 'PATCH', { status: 'approved', feedback: 'Great work Karan!' }, ut);
check('team lead cannot approve a report', r.status === 403);

r = call(`/api/reports/${reportId}`, 'PATCH', { status: 'approved', feedback: 'Great work Karan!' }, ct);
check('cofounder approves report', r.status === 200 && r.data.report?.status === 'approved');

// 25. Employee receives approval notification
r = call('/api/bootstrap', 'GET', {}, ut2);
const approvalNotif = r.data.notifications?.find(n => n.type === 'work_approved');
check('employee notified of approval', !!approvalNotif);

// 26. Mark all notifications read
r = call('/api/notifications/read', 'POST', { all: true }, ut2);
check('mark-all read', r.status === 200 && r.data.snapshot?.notifications.every(n => n.read));

// 27. Create cross-team project
r = call('/api/projects', 'POST', { title: 'Website Launch', departmentIds: ['Development'], deadline: '2027-02-28' }, ct);
check('project created', r.status === 200 && r.data.project?.id);
const projId = r.data.project?.id;

// 28. Employee cannot edit project
r = call(`/api/projects/${projId}`, 'PATCH', { title: 'Hacked' }, ut2);
check('employee cannot edit project', r.status === 403);

// 29. Project member can post to discussion
r = call(`/api/projects/${projId}/discussions`, 'POST', { content: 'Hello team, I\'ve started the work.' }, ut2);
check('member posts discussion', r.status === 200 && r.data.project?.discussions?.length > 0);

// 30. Cofounder can add employee via /api/users
const email3 = `coadd${Date.now()}@startup.com`;
r = call('/api/users', 'POST', { name: 'New Employee', email: email3, designation: 'QA Engineer', department: 'Development', role: 'employee' }, ct);
check('cofounder adds employee', r.status === 200 && r.data.user?.name === 'New Employee');

// 31. Added employee starts with demo123
r = call('/api/auth/login', 'POST', { email: email3, password: 'demo123' });
check('cofounder-added employee can login with demo123', r.status === 200);

// 32. User self-service profile update
r = call(`/api/users/${uid2}`, 'PATCH', { name: 'Karan Singh Updated', designation: 'Senior Backend Eng' }, ut2);
check('employee updates own profile', r.status === 200 && r.data.user?.name === 'Karan Singh Updated');

// 33. Employee cannot change own role
r = call(`/api/users/${uid2}`, 'PATCH', { role: 'ceo' }, ut2);
check('employee cannot self-elevate role', r.status === 403);

// 34. Hashes never leak in API responses
const usersInSnapshot = r.data.snapshot?.users ?? [];
const leaked = JSON.stringify(usersInSnapshot[0] || {}).match(/"_salt"|"_hash"/);
check('no hash/salt in user payloads', !leaked);

// 35. Logout invalidates token
r = call('/api/auth/logout', 'POST', {}, ut2);
r = call('/api/bootstrap', 'GET', {}, ut2);
check('token invalidated after logout', r.status === 401);

// 36. Session restore works
r = call('/api/me', 'GET', {}, ct);
check('session restore via /api/me', r.status === 200 && r.data.user?.role === 'ceo');

// 37. Team rename cascades
r = call(`/api/teams/${tid}`, 'PATCH', { name: 'Engineering' }, ct);
const renamedDept = r.data.snapshot?.users?.find(u => u.id === uid)?.department;
check('team rename cascades to member department', r.status === 200 && renamedDept === 'Engineering');

// 38. Delete team
r = call(`/api/teams/${tid}`, 'DELETE', {}, ct);
check('cofounder deletes team', r.status === 200);
r = call('/api/bootstrap', 'GET', {}, ct);
check('team removed from bootstrap', !r.data.teams?.find(t => t.id === tid));

const failed = results.filter(x => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length) {
  console.log('\nFailed:', failed.map(x => x.name).join(', '));
  process.exit(1);
}
