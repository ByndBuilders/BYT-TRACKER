// bynd-tracker realtime backend — Node + Postgres.
// Responsibilities: auth (signup/login), data persistence, mutations with
// permission checks, notification fan-out, SSE realtime push.
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ? Number(process.env.PORT) : 8787;
// Local dev without DATABASE_URL falls back to a JSON file next to this one.
const DB_FILE = process.env.DB_PATH || path.join(__dirname, 'db.json');

// ─── Optional demo seed (opt-in only) ────────────────────────────────────────
// Nothing is seeded by default. A fresh database starts empty, and the first
// account created from the sign-up screen becomes the workspace owner (ceo).
// Set SEED_DEMO=1 to put the three demo cofounders on an empty database.
const SEED_DEMO = /^(1|true|yes)$/i.test(String(process.env.SEED_DEMO || ''));
const COFOUNDERS = [
  { id: 'cof1', name: 'Arjun Mehta', email: 'cofounder-1@startup.com', designation: 'Cofounder' },
  { id: 'cof2', name: 'Diya Kapoor', email: 'cofounder-2@startup.com', designation: 'Cofounder' },
  { id: 'cof3', name: 'Kabir Nair', email: 'cofounder-3@startup.com', designation: 'Cofounder' },
];

const uid = (p = 'id') => `${p}_${crypto.randomUUID().slice(0, 13)}`;
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  const { hash: candidate } = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(hash, 'hex'));
}
// ─── Outbound email ────────────────────────────────────────────────────────────
// One provider, one key. With no key nothing is sent and the caller is told so.
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const EMAIL_FROM = process.env.EMAIL_FROM || 'byt tracker <onboarding@resend.dev>';
const escapeHtml = (v) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function emailTaskAssigned(task, assigneeIds, actor) {
  if (!RESEND_API_KEY) return { sent: 0, skipped: 'no_email_configured' };
  const people = assigneeIds.map(id => findUser(id)).filter(Boolean);
  let sent = 0;
  for (const person of people) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: [person.email],
          subject: `New task: ${task.title}`,
          html: `<p>${escapeHtml(actor.name)} assigned you a task in byt tracker.</p>`
            + `<p><strong>${escapeHtml(task.title)}</strong><br/>${escapeHtml(task.department)} · due ${escapeHtml(task.deadline)}</p>`
            + `<p>${escapeHtml(task.description)}</p>`,
        }),
      });
      if (res.ok) sent += 1;
    } catch { /* counted as not sent */ }
  }
  return { sent, skipped: sent < people.length ? 'some_failed' : undefined };
}

const initials = (name) => name.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);

// ─── Store ────────────────────────────────────────────────────────────────────
let db = {
  users: [], tokens: {}, teams: [], tasks: [], projects: [],
  reports: [], tickets: [], notifications: [], activityFeed: [],
};

const store = await openStore({ jsonPath: DB_FILE });

async function seedIfEmpty() {
  if (!SEED_DEMO) return;
  if (db.users.length) return;
  for (const cof of COFOUNDERS) {
    const { salt, hash } = hashPassword('demo123');
    db.users.push({
      id: cof.id, name: cof.name, email: cof.email, salt, hash,
      role: 'ceo', department: 'Operations', designation: cof.designation,
      avatar: initials(cof.name), managerId: undefined,
      joinDate: today(), active: true,
    });
  }
  await persist();
}

async function load() {
  await store.init();
  const loaded = await store.load();
  db = { ...db, ...loaded };
  await seedIfEmpty();
}

// Every mutation awaits this: the write is committed before the response goes out.
function persist() {
  return store.persist(db);
}

// Cheap cached DB reachability for /health (never blocks a probe for long).
let dbHealth = { ok: true, at: 0 };
async function dbReachable() {
  if (Date.now() - dbHealth.at < 15000) return dbHealth.ok;
  try { dbHealth = { ok: await store.health(), at: Date.now() }; }
  catch { dbHealth = { ok: false, at: Date.now() }; }
  return dbHealth.ok;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function sanitizeUser(u) {
  const { salt, hash, ...safe } = u;
  return safe;
}
const findUser = (id) => db.users.find(u => u.id === id);
const findTeamByName = (name) => db.teams.find(t => t.name.toLowerCase() === String(name || '').toLowerCase());
// A department is a team workspace. The employee form can name one that does not
// exist yet, so make it rather than refusing: it then shows up everywhere teams do.
function ensureTeam(name, memberIds = [], leadId = '') {
  const trimmed = String(name || '').trim();
  if (!trimmed) return null;
  const existing = findTeamByName(trimmed);
  if (existing) return existing;
  const team = {
    id: uid('t'), name: trimmed, description: 'No description provided.',
    leadId, memberIds: Array.from(new Set(memberIds.filter(Boolean))), createdAt: today(),
  };
  db.teams.push(team);
  return team;
}
const cofounders = () => db.users.filter(u => u.role === 'ceo' && u.active);
const deptLead = (dept) => db.users.find(u => u.role === 'team_lead' && u.department === dept && u.active);

function snapshotFor(userId) {
  const me = findUser(userId);
  return {
    users: db.users.map(sanitizeUser),
    teams: db.teams,
    tasks: db.tasks,
    projects: db.projects,
    reports: db.reports,
    tickets: db.tickets,
    notifications: db.notifications.filter(n => n.userId === userId),
    activityFeed: db.activityFeed,
    me: me ? sanitizeUser(me) : null,
  };
}

function notify(userId, type, title, message, related) {
  const n = {
    id: uid('n'), userId, type, title, message, read: false, createdAt: now(),
    relatedId: related?.id, relatedType: related?.type,
  };
  db.notifications.unshift(n);
  emit('notification', { userId, notification: n });
  return n;
}

function activity(actorId, type, description, relatedId) {
  db.activityFeed.unshift({ id: uid('a'), type, actorId, description, createdAt: now(), relatedId });
  if (db.activityFeed.length > 400) db.activityFeed.length = 400;
}

// ─── SSE hub ─────────────────────────────────────────────────────────────────
const sseClients = new Set(); // {res, userId}

function emit(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of sseClients) {
    try { c.res.write(payload); } catch { sseClients.delete(c); }
  }
}
const broadcastSnapshot = () => emit('snapshot', { at: now() });

setInterval(() => {
  for (const c of sseClients) { try { c.res.write(': hb\n\n'); } catch { sseClients.delete(c); } }
}, 25000).unref();

// ─── HTTP plumbing ────────────────────────────────────────────────────────────
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 5e6) req.destroy(); });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(Object.assign(new Error('Invalid JSON body'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function authUser(req, url) {
  const token =
    (req.headers.authorization || '').replace(/^Bearer\s+/i, '') ||
    url.searchParams.get('token') || '';
  const userId = token && db.tokens[token];
  return userId ? findUser(userId) : null;
}

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

function matchRoute(method, pathname) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const keys = [];
    const rx = new RegExp('^' + r.pattern.replace(/:[^/]+/g, seg => { keys.push(seg.slice(1)); return '([^/]+)'; }) + '$');
    const m = pathname.match(rx);
    if (m) {
      const params = {};
      keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { handler: r.handler, params };
    }
  }
  return null;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
route('POST', '/api/auth/signup', async (req, res, body) => {
  const { name, email, password, department, designation, role } = body;
  if (!name || !email || !password) return send(res, 400, { error: 'Name, email and password are required.' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { error: 'Please enter a valid email address.' });
  if (String(password).length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });
  if (db.users.some(u => u.email.toLowerCase() === String(email).toLowerCase()))
    return send(res, 409, { error: 'An account with this email already exists. Try signing in instead.' });
  // The first account in an empty database owns the workspace.
  const isFirstUser = db.users.length === 0;
  const safeRole = isFirstUser ? 'ceo' : role === 'team_lead' ? 'team_lead' : 'employee';
  const dept = String(department || '').trim() || (isFirstUser ? 'Operations' : 'General');
  const { salt, hash } = hashPassword(password);
  const team = findTeamByName(dept);
  const user = {
    id: uid('u'), name: String(name).trim(), email: String(email).trim().toLowerCase(),
    salt, hash, role: safeRole, department: team ? team.name : dept,
    designation: String(designation || (isFirstUser ? 'Cofounder' : 'Team Member')).trim(),
    avatar: initials(name), managerId: undefined,
    joinDate: today(), active: true,
  };
  db.users.push(user);
  if (team && !team.memberIds.includes(user.id)) team.memberIds.push(user.id);
  notify(user.id, 'added_to_project', 'Welcome to byt tracker',
    isFirstUser
      ? 'You created this workspace, so your account is the owner (cofounder). Create a team workspace, then invite the rest of the team by having them sign up.'
      : `Your ${safeRole === 'team_lead' ? 'team lead' : 'team member'} account is ready. You can view your dashboard and submit daily updates.`);
  cofounders().forEach(cf => cf.id !== user.id && notify(cf.id, 'report_submitted', 'New signup',
    `${user.name} (${user.department}) created an account.`));
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = user.id;
  await persist();
  send(res, 200, { token, user: sanitizeUser(user), snapshot: snapshotFor(user.id) });
});

route('POST', '/api/auth/login', async (req, res, body) => {
  const { email, password } = body;
  const user = db.users.find(u => u.email.toLowerCase() === String(email || '').toLowerCase());
  // Distinct messages: this is a small private workspace with open sign-up and no
  // password-reset flow, so telling someone which half was wrong costs nothing and
  // saves a support round trip.
  if (!user) return send(res, 401, { error: 'No account with that email. Check the address, or create an account.' });
  if (!verifyPassword(String(password || ''), user.salt, user.hash))
    return send(res, 401, { error: 'Wrong password for that email. Try again.' });
  if (!user.active) return send(res, 403, { error: 'This account has been deactivated. Contact a cofounder.' });
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = user.id;
  await persist();
  send(res, 200, { token, user: sanitizeUser(user), snapshot: snapshotFor(user.id) });
});

route('POST', '/api/auth/logout', async (req, res, _body, user, token) => {
  if (token) delete db.tokens[token];
  await persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/me', async (req, res, _body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  send(res, 200, { user: sanitizeUser(user), snapshot: snapshotFor(user.id) });
});

route('GET', '/api/bootstrap', async (req, res, _body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  send(res, 200, snapshotFor(user.id));
});

// ─── Notifications ────────────────────────────────────────────────────────────
route('POST', '/api/notifications/read', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (body.all) db.notifications.forEach(n => { if (n.userId === user.id) n.read = true; });
  else (body.ids || []).forEach(id => {
    const n = db.notifications.find(x => x.id === id && x.userId === user.id);
    if (n) n.read = true;
  });
  await persist();
  broadcastSnapshot();
  send(res, 200, { ok: true, snapshot: snapshotFor(user.id) });
});

// ─── Tasks ────────────────────────────────────────────────────────────────────
function canManageTask(user, task) {
  if (user.role === 'ceo') return true;
  if (user.role === 'team_lead') return task.department === user.department;
  return false;
}

route('POST', '/api/tasks', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role === 'employee') return send(res, 403, { error: 'Only cofounders and team leads can create tasks.' });
  const { title, description, department, projectId, assigneeIds, priority, startDate, deadline, estimatedHours, category, referenceLinks, instructions, parentTaskId, emailAssignees } = body;
  if (!title || !deadline || !department) return send(res, 400, { error: 'Title, department and deadline are required.' });
  // A sub-task is a piece of a bigger task, so it has to live in the same project.
  let parent = null;
  if (parentTaskId) {
    parent = db.tasks.find(t => t.id === parentTaskId);
    if (!parent) return send(res, 400, { error: 'That parent task no longer exists.' });
    if (parent.projectId && projectId && parent.projectId !== projectId)
      return send(res, 400, { error: 'A sub-task has to sit in the same project as the task it belongs to.' });
  }
  if (user.role === 'team_lead' && department !== user.department)
    return send(res, 403, { error: 'Team leads can only create tasks for their own department.' });
  const assignees = Array.isArray(assigneeIds) ? assigneeIds.filter(id => findUser(id)) : [];
  // A task added inside a project can start unassigned: the work is known before the
  // person is. A task with no project still has to name someone.
  if (!assignees.length && !projectId) return send(res, 400, { error: 'Assign at least one person or the whole team.' });
  const task = {
    id: uid('task'), title: String(title).trim(),
    description: String(description || 'No description provided.'),
    department, projectId: projectId || parent?.projectId || undefined,
    parentTaskId: parent ? parent.id : undefined,
    assigneeIds: assignees, creatorId: user.id,
    // Priority is set by cofounders only; everyone else gets the default.
    priority: user.role === 'ceo' ? (priority || 'medium') : 'medium', status: 'todo',
    startDate: startDate || today(), deadline,
    estimatedHours: Number(estimatedHours) || 8,
    category: category || 'General',
    referenceLinks: Array.isArray(referenceLinks) ? referenceLinks : [],
    attachments: [], instructions: instructions || undefined,
    comments: [], createdAt: now(), updatedAt: now(),
  };
  db.tasks.unshift(task);
  activity(user.id, 'task_update', `${user.name} created task "${task.title}"`, task.id);
  assignees.forEach(id => id !== user.id && notify(id, 'task_assigned', 'New task assigned',
    `${user.name} assigned you "${task.title}". Deadline: ${task.deadline}.`, { id: task.id, type: 'task' }));
  // The mail is opt-in per task, and only goes out when a sender is configured.
  const email = emailAssignees ? await emailTaskAssigned(task, assignees, user) : undefined;
  await persist(); broadcastSnapshot();
  send(res, 200, { task, email, snapshot: snapshotFor(user.id) });
});

route('PATCH', '/api/tasks/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const task = db.tasks.find(t => t.id === params.id);
  if (!task) return send(res, 404, { error: 'Task not found.' });
  const isAssignee = task.assigneeIds.includes(user.id);
  const manager = canManageTask(user, task);
  if (!manager && !isAssignee) return send(res, 403, { error: 'You cannot modify this task.' });

  if ('priority' in body && body.priority !== task.priority && user.role !== 'ceo')
    return send(res, 403, { error: 'Only cofounders can set a task priority.' });
  // Closing a task is a cofounder's call: anyone else's Completed lands In Review.
  // Marking work complete sends it for review, whoever is doing it: a cofounder's own
  // task is not special, because that made the task look finished the moment the person
  // working on it said so. The only way into Completed is a cofounder closing a task
  // that is already In Review.
  const closingForReal = body.status === 'completed' && task.status === 'in_review' && user.role === 'ceo';
  const askedForCompletion = body.status === 'completed' && !closingForReal;
  if (askedForCompletion) body.status = 'in_review';
  const restricted = ['deadline', 'assigneeIds', 'department', 'projectId'];
  for (const key of restricted) {
    if (key in body && !manager) return send(res, 403, { error: `Only cofounders or your team lead can change the ${key === 'assigneeIds' ? 'assignment' : key}.` });
  }
  const before = { status: task.status, priority: task.priority, deadline: task.deadline };
  const beforeAssignees = [...task.assigneeIds];
  ['title', 'description', 'status', 'priority', 'deadline', 'startDate', 'estimatedHours',
   'category', 'referenceLinks', 'attachments', 'instructions', 'assigneeIds', 'projectId', 'parentTaskId'].forEach(k => {
    if (k in body) task[k] = body[k];
  });
  task.updatedAt = now();

  if (body.status && body.status !== before.status) {
    activity(user.id, 'task_update', `${user.name} moved "${task.title}" to ${String(body.status).replace(/_/g, ' ')}`, task.id);
    task.assigneeIds.forEach(id => id !== user.id && notify(id,
      body.status === 'completed' ? 'task_completed' : 'task_assigned',
      body.status === 'completed' ? 'Task completed' : 'Task status changed',
      `${user.name} moved "${task.title}" to ${String(body.status).replace(/_/g, ' ')}.`,
      { id: task.id, type: 'task' }));
  }
  if (askedForCompletion) {
    activity(user.id, 'task_update', `${user.name} submitted "${task.title}" for review`, task.id);
    db.users.filter(u => u.role === 'ceo' && u.active && u.id !== user.id).forEach(cf =>
      notify(cf.id, 'task_update', 'Task ready to close',
        `${user.name} marked "${task.title}" complete. It is waiting for a cofounder to close it.`,
        { id: task.id, type: 'task' }));
  }
  if ('assigneeIds' in body) {
    const added = task.assigneeIds.filter(id => !beforeAssignees.includes(id));
    if (added.length) {
      activity(user.id, 'task_update', `${user.name} assigned "${task.title}"`, task.id);
      added.forEach(id => id !== user.id && notify(id, 'task_assigned', 'Task assigned to you',
        `${user.name} assigned you "${task.title}". Deadline: ${task.deadline}.`, { id: task.id, type: 'task' }));
    }
  }
  if ('priority' in body && body.priority !== before.priority) {
    activity(user.id, 'deadline', `${user.name} set "${task.title}" priority to ${body.priority}`, task.id);
    task.assigneeIds.forEach(id => id !== user.id && notify(id, 'deadline_changed', 'Task priority changed',
      `${user.name} changed "${task.title}" to ${body.priority} priority.`, { id: task.id, type: 'task' }));
  }
  if ('deadline' in body && body.deadline !== before.deadline) {
    activity(user.id, 'deadline', `${user.name} changed the deadline of "${task.title}"`, task.id);
    task.assigneeIds.forEach(id => id !== user.id && notify(id, 'deadline_changed', 'Deadline changed',
      `The deadline for "${task.title}" is now ${body.deadline}.`, { id: task.id, type: 'task' }));
  }
  await persist(); broadcastSnapshot();
  send(res, 200, { task, snapshot: snapshotFor(user.id) });
});

route('POST', '/api/tasks/:id/comments', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const task = db.tasks.find(t => t.id === params.id);
  if (!task) return send(res, 404, { error: 'Task not found.' });
  const content = String(body.content || '').trim();
  if (!content) return send(res, 400, { error: 'Comment cannot be empty.' });
  task.comments.push({ id: uid('c'), authorId: user.id, content, createdAt: now() });
  task.updatedAt = now();
  activity(user.id, 'task_update', `${user.name} commented on "${task.title}"`, task.id);
  task.assigneeIds.forEach(id => {
    if (id === user.id) return;
    const assignee = findUser(id);
    const mentioned = assignee && content.includes(assignee.name.split(' ')[0]);
    notify(id, mentioned ? 'mention' : 'new_comment', mentioned ? 'You were mentioned' : 'New comment',
      `${user.name} commented on "${task.title}": ${content.slice(0, 60)}${content.length > 60 ? '…' : ''}`,
      { id: task.id, type: 'task' });
  });
  await persist(); broadcastSnapshot();
  send(res, 200, { task, snapshot: snapshotFor(user.id) });
});

// ─── Projects ──────────────────────────────────────────────────────────────────
route('POST', '/api/projects', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role !== 'ceo') return send(res, 403, { error: 'Only cofounders can create projects.' });
  const { title, description, departmentIds, deadline } = body;
  if (!title || !deadline || !Array.isArray(departmentIds) || !departmentIds.length)
    return send(res, 400, { error: 'Title, participating departments and deadline are required.' });
  const members = new Set([user.id]);
  db.users.forEach(u => { if (departmentIds.includes(u.department) && u.role !== 'ceo') members.add(u.id); });
  const project = {
    id: uid('proj'), title: String(title).trim(), description: String(description || 'No description provided.'),
    ownerId: user.id, departmentIds, memberIds: [...members],
    status: 'active', startDate: today(), deadline,
    milestones: [], taskIds: [], discussions: [], sharedFiles: [],
    createdAt: now(), isCrossTeam: departmentIds.length > 1,
  };
  db.projects.unshift(project);
  activity(user.id, 'collaboration', `${user.name} created ${project.isCrossTeam ? 'cross-team ' : ''}project "${project.title}"`, project.id);
  project.memberIds.forEach(id => id !== user.id && notify(id, 'added_to_project', 'Added to a project',
    `You were added to "${project.title}".`, { id: project.id, type: 'project' }));
  await persist(); broadcastSnapshot();
  send(res, 200, { project, snapshot: snapshotFor(user.id) });
});

route('PATCH', '/api/projects/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const project = db.projects.find(p => p.id === params.id);
  if (!project) return send(res, 404, { error: 'Project not found.' });
  if (user.role !== 'ceo' && user.id !== project.ownerId)
    return send(res, 403, { error: 'Only cofounders or the project owner can edit this project.' });
  ['title', 'description', 'status', 'deadline', 'departmentIds', 'memberIds', 'milestones', 'isCrossTeam', 'taskIds'].forEach(k => {
    if (k in body) project[k] = body[k];
  });
  if (Array.isArray(body.departmentIds)) project.isCrossTeam = body.departmentIds.length > 1;
  await persist(); broadcastSnapshot();
  send(res, 200, { project, snapshot: snapshotFor(user.id) });
});

// Add several tasks to a project in one go, unassigned, so a project can be planned
// out up front and the people assigned as work starts.
route('POST', '/api/projects/:id/tasks', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role === 'employee') return send(res, 403, { error: 'Only cofounders and team leads can create tasks.' });
  const project = db.projects.find(p => p.id === params.id);
  if (!project) return send(res, 404, { error: 'Project not found.' });
  if (!project.memberIds.includes(user.id) && user.role !== 'ceo')
    return send(res, 403, { error: 'You are not a member of this project.' });
  const titles = (Array.isArray(body.titles) ? body.titles : [])
    .map(t => String(t || '').trim()).filter(Boolean);
  if (!titles.length) return send(res, 400, { error: 'Add at least one task title.' });
  if (titles.length > 40) return send(res, 400, { error: 'Add 40 tasks at a time at most.' });
  // The task belongs to the project's own department; a lead creating from their own
  // department keeps theirs so they can still manage what they made.
  const department = user.role === 'team_lead' && project.departmentIds.includes(user.department)
    ? user.department
    : (project.departmentIds[0] || user.department);
  const deadline = body.deadline || project.deadline;
  const created = titles.map(title => ({
    id: uid('task'), title, description: 'No description provided.',
    department, projectId: project.id, assigneeIds: [], creatorId: user.id,
    priority: 'medium', status: 'todo',
    startDate: today(), deadline,
    estimatedHours: 8, category: 'General',
    referenceLinks: [], attachments: [], comments: [],
    createdAt: now(), updatedAt: now(),
  }));
  // Newest first is how every other list in the app works, so they are unshifted in
  // reverse: the tasks then read in the order they were typed in the form.
  [...created].reverse().forEach(t => {
    db.tasks.unshift(t);
    if (!project.taskIds.includes(t.id)) project.taskIds.push(t.id);
  });
  activity(user.id, 'task_update',
    `${user.name} added ${created.length} task${created.length === 1 ? '' : 's'} to "${project.title}"`, project.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { tasks: created, snapshot: snapshotFor(user.id) });
});

route('POST', '/api/projects/:id/discussions', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const project = db.projects.find(p => p.id === params.id);
  if (!project) return send(res, 404, { error: 'Project not found.' });
  if (!project.memberIds.includes(user.id) && user.role !== 'ceo')
    return send(res, 403, { error: 'You are not a member of this project.' });
  const content = String(body.content || '').trim();
  if (!content) return send(res, 400, { error: 'Message cannot be empty.' });
  project.discussions.push({ id: uid('d'), authorId: user.id, content, createdAt: now() });
  activity(user.id, 'collaboration', `${user.name} posted in "${project.title}" discussion`, project.id);
  project.memberIds.forEach(id => {
    if (id === user.id) return;
    const member = findUser(id);
    if (member && content.includes(member.name.split(' ')[0])) {
      notify(id, 'mention', 'You were mentioned',
        `${user.name} mentioned you in "${project.title}" discussion.`, { id: project.id, type: 'project' });
    }
  });
  await persist(); broadcastSnapshot();
  send(res, 200, { project, snapshot: snapshotFor(user.id) });
});

// ─── Daily reports ─────────────────────────────────────────────────────────────
route('POST', '/api/reports', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const r = body.report || body;
  if (!r.workedOn || !r.accomplishments) return send(res, 400, { error: 'Work summary and accomplishments are required.' });
  const report = {
    id: uid('dr'), employeeId: user.id, date: r.date || today(),
    workedOn: String(r.workedOn), taskIds: Array.isArray(r.taskIds) ? r.taskIds : [],
    accomplishments: String(r.accomplishments), pending: String(r.pending || ''),
    tomorrowPlan: String(r.tomorrowPlan || ''),
    hasBlocker: !!r.hasBlocker, blockerDescription: r.blockerDescription || undefined,
    hoursSpent: Number(r.hoursSpent) || 0,
    evidences: Array.isArray(r.evidences) ? r.evidences : [],
    additionalComments: r.additionalComments || undefined,
    status: 'pending', feedback: undefined, reviewedBy: undefined,
    submittedAt: now(), isDraft: !!r.isDraft,
  };
  db.reports.unshift(report);
  if (!report.isDraft) {
    activity(user.id, 'submission', `${user.name} submitted a daily work report`, report.id);
    cofounders().forEach(cf => cf.id !== user.id && notify(cf.id, 'report_submitted', 'Daily report submitted',
      `${user.name} (${user.department}) submitted today's work report.`, { id: report.id, type: 'report' }));
    const lead = deptLead(user.department);
    if (lead && lead.id !== user.id) notify(lead.id, 'report_submitted', 'Daily report submitted',
      `${user.name} submitted today's work report for your review.`, { id: report.id, type: 'report' });
    if (user.managerId && user.managerId !== user.id)
      notify(user.managerId, 'report_submitted', 'Daily report submitted',
        `${user.name} submitted today's work report for your review.`, { id: report.id, type: 'report' });
  }
  await persist(); broadcastSnapshot();
  send(res, 200, { report, snapshot: snapshotFor(user.id) });
});

route('PATCH', '/api/reports/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const report = db.reports.find(x => x.id === params.id);
  if (!report) return send(res, 404, { error: 'Report not found.' });
  const employee = findUser(report.employeeId);
  const canReview = user.role === 'ceo' || (user.role === 'team_lead' && employee && employee.department === user.department);
  if (!canReview) return send(res, 403, { error: 'Only cofounders or the employee\'s team lead can review reports.' });
  // Approval only flows down: a team lead can request changes but cannot approve.
  if (body.status === 'approved' && user.role !== 'ceo')
    return send(res, 403, { error: 'Only a cofounder can approve a report. You can request changes and leave feedback.' });
  if (body.status) report.status = body.status === 'approved' ? 'approved' : body.status === 'changes_requested' ? 'changes_requested' : 'pending';
  if ('feedback' in body) report.feedback = body.feedback || undefined;
  report.reviewedBy = user.id;
  activity(user.id, 'submission', `${user.name} ${report.status === 'approved' ? 'approved' : 'reviewed'} ${employee?.name}'s daily report`, report.id);
  notify(report.employeeId,
    report.status === 'approved' ? 'work_approved' : 'changes_requested',
    report.status === 'approved' ? 'Work report approved' : 'Changes requested',
    `${user.name} ${report.status === 'approved' ? 'approved' : 'requested changes on'} your daily report.${report.feedback ? ` Feedback: ${report.feedback}` : ''}`,
    { id: report.id, type: 'report' });
  await persist(); broadcastSnapshot();
  send(res, 200, { report, snapshot: snapshotFor(user.id) });
});

// Remove a report. A cofounder can remove anyone's (a test row, a duplicate); the author
// can remove their own draft.
route('DELETE', '/api/reports/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const index = db.reports.findIndex(x => x.id === params.id);
  if (index < 0) return send(res, 404, { error: 'Report not found.' });
  const report = db.reports[index];
  const ownDraft = report.employeeId === user.id && report.isDraft;
  if (user.role !== 'ceo' && !ownDraft)
    return send(res, 403, { error: 'Only a cofounder can delete a report.' });
  const employee = findUser(report.employeeId);
  db.reports.splice(index, 1);
  activity(user.id, 'submission', `${user.name} deleted a daily report from ${employee?.name || 'an employee'}`, report.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { ok: true, snapshot: snapshotFor(user.id) });
});

// The author's way back in. After a cofounder requests changes the report is locked
// to review; this is how the person edits it and sends it for review again. A draft
// takes the same path when they finish it.
route('POST', '/api/reports/:id/resubmit', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const report = db.reports.find(x => x.id === params.id);
  if (!report) return send(res, 404, { error: 'Report not found.' });
  if (report.employeeId !== user.id)
    return send(res, 403, { error: 'Only the person who wrote this report can resubmit it.' });
  const wasDraft = !!report.isDraft;
  if (!wasDraft && report.status === 'approved')
    return send(res, 409, { error: 'This report is already approved, so there is nothing to resubmit.' });
  if (!wasDraft && report.status === 'pending')
    return send(res, 409, { error: 'This report is already waiting for review.' });
  const r = body.report || body;
  if (!r.workedOn || !r.accomplishments)
    return send(res, 400, { error: 'Work summary and accomplishments are required.' });
  report.workedOn = String(r.workedOn);
  if (Array.isArray(r.taskIds)) report.taskIds = r.taskIds;
  report.accomplishments = String(r.accomplishments);
  report.pending = String(r.pending || '');
  report.tomorrowPlan = String(r.tomorrowPlan || '');
  report.hasBlocker = !!r.hasBlocker;
  report.blockerDescription = r.hasBlocker ? (r.blockerDescription || undefined) : undefined;
  report.hoursSpent = Number(r.hoursSpent) || 0;
  if (Array.isArray(r.evidences)) report.evidences = r.evidences;
  report.additionalComments = r.additionalComments || undefined;
  report.isDraft = false;
  report.status = 'pending';
  report.reviewedBy = undefined;
  report.resubmittedAt = now();
  report.resubmitCount = (report.resubmitCount || 0) + 1;
  // The last feedback stays on the report: it is what they were asked to change.
  activity(user.id, 'submission',
    wasDraft
      ? `${user.name} submitted a daily work report`
      : `${user.name} resubmitted a daily work report after changes were requested`,
    report.id);
  const title = wasDraft ? 'Daily report submitted' : 'Report resubmitted';
  const line = wasDraft
    ? `${user.name} (${user.department}) submitted a work report for review.`
    : `${user.name} (${user.department}) resubmitted their work report after your changes. It is waiting for review again.`;
  cofounders().forEach(cf => cf.id !== user.id && notify(cf.id, 'report_submitted', title, line, { id: report.id, type: 'report' }));
  const lead = deptLead(user.department);
  if (lead && lead.id !== user.id) notify(lead.id, 'report_submitted', title, line, { id: report.id, type: 'report' });
  if (user.managerId && user.managerId !== user.id) notify(user.managerId, 'report_submitted', title, line, { id: report.id, type: 'report' });
  await persist(); broadcastSnapshot();
  send(res, 200, { report, snapshot: snapshotFor(user.id) });
});

// ─── Requests (a ticket raised from a task) ────────────────────────────────────
// "Zoro needs server access on the Sumrun site" is not a task of its own, so it becomes
// a request attached to the task it is blocking, routed to whoever can answer it.
route('POST', '/api/tickets', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const { taskId, title, details, kind } = body;
  if (!title || !String(title).trim()) return send(res, 400, { error: 'Say what you need in a line.' });
  const task = taskId ? db.tasks.find(t => t.id === taskId) : null;
  if (taskId && !task) return send(res, 404, { error: 'Task not found.' });
  const ticket = {
    id: uid('tkt'),
    taskId: task ? task.id : undefined,
    projectId: task ? task.projectId : undefined,
    raisedBy: user.id,
    title: String(title).trim(),
    details: String(details || '').trim(),
    kind: ['access', 'information', 'blocker', 'other'].includes(kind) ? kind : 'other',
    status: 'open',
    createdAt: now(),
  };
  db.tickets.unshift(ticket);
  activity(user.id, 'collaboration',
    `${user.name} raised a request${task ? ` on "${task.title}"` : ''}: ${ticket.title}`, ticket.id);
  // Whoever can actually answer it: the person who made the task, the department lead, cofounders.
  const recipients = new Set();
  if (task) {
    if (task.creatorId) recipients.add(task.creatorId);
    const lead = deptLead(task.department);
    if (lead) recipients.add(lead.id);
  }
  cofounders().forEach(cf => recipients.add(cf.id));
  recipients.delete(user.id);
  recipients.forEach(id => notify(id, 'task_update', 'New request',
    `${user.name} raised "${ticket.title}"${task ? ` on "${task.title}"` : ''}.`, { id: ticket.id, type: 'ticket' }));
  await persist(); broadcastSnapshot();
  send(res, 200, { ticket, snapshot: snapshotFor(user.id) });
});

route('PATCH', '/api/tickets/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const ticket = db.tickets.find(t => t.id === params.id);
  if (!ticket) return send(res, 404, { error: 'Request not found.' });
  const task = ticket.taskId ? db.tasks.find(t => t.id === ticket.taskId) : null;
  const canClose = user.role === 'ceo' || ticket.raisedBy === user.id
    || (task && (task.creatorId === user.id || (user.role === 'team_lead' && task.department === user.department)));
  if (!canClose) return send(res, 403, { error: 'Only the person who raised this, a cofounder or the task owner can close it.' });
  if (body.status) ticket.status = body.status === 'resolved' ? 'resolved' : 'open';
  if ('resolutionNote' in body) ticket.resolutionNote = body.resolutionNote || undefined;
  if (ticket.status === 'resolved') {
    ticket.resolvedBy = user.id;
    ticket.resolvedAt = now();
  } else {
    ticket.resolvedBy = undefined;
    ticket.resolvedAt = undefined;
  }
  activity(user.id, 'collaboration', `${user.name} ${ticket.status === 'resolved' ? 'resolved' : 'reopened'} the request "${ticket.title}"`, ticket.id);
  if (ticket.raisedBy !== user.id) {
    notify(ticket.raisedBy, 'task_update',
      ticket.status === 'resolved' ? 'Request resolved' : 'Request reopened',
      `${user.name} ${ticket.status === 'resolved' ? 'resolved' : 'reopened'} your request "${ticket.title}".${ticket.resolutionNote ? ` ${ticket.resolutionNote}` : ''}`,
      { id: ticket.id, type: 'ticket' });
  }
  await persist(); broadcastSnapshot();
  send(res, 200, { ticket, snapshot: snapshotFor(user.id) });
});

// ─── Teams (workspaces) ────────────────────────────────────────────────────────
route('POST', '/api/teams', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role !== 'ceo') return send(res, 403, { error: 'Only cofounders can create team workspaces.' });
  const { name, description, leadId, memberIds } = body;
  if (!name) return send(res, 400, { error: 'Team name is required.' });
  if (findTeamByName(name)) return send(res, 409, { error: 'A team workspace with this name already exists.' });
  // The lead is optional: a workspace can start with nobody leading it.
  let lead = null;
  if (leadId) {
    lead = findUser(leadId);
    if (!lead) return send(res, 400, { error: 'Selected team lead was not found.' });
  }
  const members = Array.from(new Set([...(lead ? [lead.id] : []), ...(Array.isArray(memberIds) ? memberIds : [])]));
  const team = { id: uid('t'), name: String(name).trim(), description: String(description || 'No description provided.'), leadId: lead ? lead.id : '', memberIds: members, createdAt: today() };
  db.teams.push(team);
  if (lead) lead.role = 'team_lead';
  members.forEach(id => {
    const u = findUser(id);
    if (u) { u.department = team.name; if (lead && u.role === 'team_lead' && id !== lead.id) u.role = 'employee'; }
    if (id !== user.id) notify(id, 'added_to_project', 'New team workspace',
      `You now have access to the ${team.name} workspace.`, { id: team.id, type: 'project' });
  });
  activity(user.id, 'collaboration', `${user.name} created the ${team.name} workspace`, team.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { team, snapshot: snapshotFor(user.id) });
});

route('PATCH', '/api/teams/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const team = db.teams.find(t => t.id === params.id);
  if (!team) return send(res, 404, { error: 'Team not found.' });
  if (user.role !== 'ceo') return send(res, 403, { error: 'Only cofounders can manage workspace access.' });

  if ('name' in body && body.name && body.name !== team.name) {
    if (findTeamByName(body.name)) return send(res, 409, { error: 'A team with this name already exists.' });
    const old = team.name;
    team.name = String(body.name).trim();
    team.memberIds.concat([team.leadId]).forEach(id => {
      const u = findUser(id); if (u && u.department === old) u.department = team.name;
    });
    db.tasks.forEach(t => { if (t.department === old) t.department = team.name; });
    db.projects.forEach(p => { p.departmentIds = p.departmentIds.map(d => d === old ? team.name : d); });
    db.users.forEach(u => { if (u.department === old) u.department = team.name; });
  }
  if ('description' in body) team.description = body.description;
  if ('leadId' in body && !body.leadId) {
    // Clearing the lead leaves the workspace without one; membership is untouched.
    const oldLead = findUser(team.leadId);
    if (oldLead && oldLead.role === 'team_lead' && !db.teams.some(t => t.leadId === oldLead.id && t.id !== team.id)) oldLead.role = 'employee';
    team.leadId = '';
  }
  if ('leadId' in body && body.leadId) {
    const oldLead = findUser(team.leadId);
    if (oldLead && oldLead.role === 'team_lead' && !db.teams.some(t => t.leadId === oldLead.id && t.id !== team.id)) oldLead.role = 'employee';
    team.leadId = body.leadId;
    const lead = findUser(body.leadId);
    if (lead) { lead.role = 'team_lead'; lead.department = team.name; if (!team.memberIds.includes(lead.id)) team.memberIds.push(lead.id); }
    notify(body.leadId, 'added_to_project', 'You are now a team lead',
      `You lead the ${team.name} workspace.`, { id: team.id, type: 'project' });
  }
  if (Array.isArray(body.memberIds)) {
    const added = body.memberIds.filter(id => !team.memberIds.includes(id));
    const removed = team.memberIds.filter(id => !body.memberIds.includes(id) && id !== team.leadId);
    team.memberIds = Array.from(new Set([team.leadId, ...body.memberIds]));
    added.forEach(id => {
      const u = findUser(id);
      if (u) u.department = team.name;
      if (id !== user.id) notify(id, 'added_to_project', 'Workspace access granted',
        `You were added to the ${team.name} workspace.`, { id: team.id, type: 'project' });
    });
    removed.forEach(id => notify(id, 'added_to_project', 'Workspace access removed',
      `You were removed from the ${team.name} workspace.`, { id: team.id, type: 'project' }));
  }
  activity(user.id, 'collaboration', `${user.name} updated the ${team.name} workspace`, team.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { team, snapshot: snapshotFor(user.id) });
});

route('DELETE', '/api/teams/:id', async (req, res, _body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role !== 'ceo') return send(res, 403, { error: 'Only cofounders can delete workspaces.' });
  const idx = db.teams.findIndex(t => t.id === params.id);
  if (idx === -1) return send(res, 404, { error: 'Team not found.' });
  const [team] = db.teams.splice(idx, 1);
  activity(user.id, 'collaboration', `${user.name} deleted the ${team.name} workspace`, team.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { ok: true, snapshot: snapshotFor(user.id) });
});

// ─── Users (directory management) ──────────────────────────────────────────────
route('POST', '/api/users', async (req, res, body, user) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role !== 'ceo') return send(res, 403, { error: 'Only cofounders can create accounts.' });
  const { name, email, designation, department, role, managerId, joinDate, password } = body;
  if (!name || !email || !designation) return send(res, 400, { error: 'Name, email and designation are required.' });
  if (!/^\S+@\S+\.\S+$/.test(String(email))) return send(res, 400, { error: 'Please enter a valid email address.' });
  if (!password || String(password).length < 6)
    return send(res, 400, { error: 'Set a password of at least 6 characters — the person signs in with it straight away.' });
  if (db.users.some(u => u.email.toLowerCase() === String(email).toLowerCase()))
    return send(res, 409, { error: 'An account with this email already exists. Use a different email, or have them sign in instead.' });
  const { salt, hash } = hashPassword(String(password));
  // Department is optional: a workspace with no teams yet must still be able to add people.
  const dept = String(department || '').trim() || 'Unassigned';
  const team = dept === 'Unassigned' ? null : ensureTeam(dept);
  const newUser = {
    id: uid('u'), name: String(name).trim(), email: String(email).trim().toLowerCase(),
    salt, hash, role: role === 'team_lead' ? 'team_lead' : role === 'ceo' ? 'ceo' : 'employee',
    department: team ? team.name : dept,
    designation: String(designation), avatar: initials(name),
    managerId: managerId || undefined, joinDate: joinDate || today(), active: true,
  };
  db.users.push(newUser);
  if (team) {
    if (!team.memberIds.includes(newUser.id)) team.memberIds.push(newUser.id);
    // A team lead added into a department that had no lead takes it.
    if (!team.leadId && newUser.role === 'team_lead') team.leadId = newUser.id;
    activity(user.id, 'collaboration', `${user.name} set up the ${team.name} department`, team.id);
  }
  notify(newUser.id, 'added_to_project', 'Welcome to byt tracker',
    `${user.name} created your account. Sign in with your email and the password they gave you.`);
  activity(user.id, 'general', `${user.name} added ${newUser.name} to the organization`, newUser.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { user: sanitizeUser(newUser), snapshot: snapshotFor(user.id) });
});

route('PATCH', '/api/users/:id', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  const target = findUser(params.id);
  if (!target) return send(res, 404, { error: 'User not found.' });
  const self = user.id === target.id;
  if (!self && user.role !== 'ceo') return send(res, 403, { error: 'You can only edit your own profile.' });
  if (!self) {
    if ('role' in body && !['employee', 'team_lead', 'ceo'].includes(body.role)) return send(res, 400, { error: 'Invalid role.' });
    ['name', 'designation', 'department', 'role', 'managerId', 'active', 'joinDate', 'email'].forEach(k => {
      if (k in body) {
        target[k] = k === 'active' ? !!body.active : k === 'managerId' ? (body.managerId || undefined) : body[k];
      }
    });
    if ('department' in body) {
      const deptName = String(body.department || '').trim();
      const team = deptName && deptName !== 'Unassigned' ? ensureTeam(deptName, [target.id]) : findTeamByName(deptName);
      db.teams.forEach(t => {
        const inTeam = t.name === (team ? team.name : deptName);
        t.memberIds = inTeam
          ? Array.from(new Set([...t.memberIds, target.id]))
          : t.memberIds.filter(id => id !== target.id);
      });
    }
    if ('active' in body && !body.active) notify(target.id, 'deadline_changed', 'Account deactivated',
      `Your account was deactivated by ${user.name}.`);
    activity(user.id, 'general', `${user.name} updated ${target.name}'s profile`, target.id);
  } else {
    // self-service profile edits only
    if ('name' in body && body.name) target.name = String(body.name).trim();
    if ('designation' in body && body.designation) target.designation = String(body.designation);
    if ('avatar' in body && body.avatar) target.avatar = body.avatar;
    if ('role' in body || 'active' in body || 'department' in body)
      return send(res, 403, { error: 'Role, department and status changes require a cofounder.' });
  }
  await persist(); broadcastSnapshot();
  send(res, 200, { user: sanitizeUser(target), snapshot: snapshotFor(user.id) });
});

route('POST', '/api/users/:id/password', async (req, res, body, user, _token, params) => {
  if (!user) return send(res, 401, { error: 'Not signed in.' });
  if (user.role !== 'ceo') return send(res, 403, { error: 'Only cofounders can reset passwords.' });
  const target = findUser(params.id);
  if (!target) return send(res, 404, { error: 'User not found.' });
  const password = String(body.password || '');
  if (password.length < 6)
    return send(res, 400, { error: 'Use at least 6 characters. They sign in with this password straight away.' });
  const { salt, hash } = hashPassword(password);
  target.salt = salt;
  target.hash = hash;
  // A reset means the old password is gone, so sessions opened with it end too.
  // A cofounder resetting their own password keeps their current session.
  if (target.id !== user.id) {
    Object.keys(db.tokens).forEach(t => { if (db.tokens[t] === target.id) delete db.tokens[t]; });
  }
  notify(target.id, 'general', 'Your password was reset',
    `${user.name} set a new password for your account. Sign in with it now.`);
  activity(user.id, 'general', `${user.name} reset the password for ${target.name}`, target.id);
  await persist(); broadcastSnapshot();
  send(res, 200, { ok: true, user: sanitizeUser(target), snapshot: snapshotFor(user.id) });
});

// ─── CORS headers ─────────────────────────────────────────────────────────────
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',').map(s => s.trim()).filter(Boolean);

function setCors(req, res) {
  const origin = req.headers.origin || '';
  const allow =
    !origin ||
    /https?:\/\/localhost(:\d+)?$/.test(origin) ||
    /\.netlify\.app$/.test(origin) ||
    /\.onrender\.com$/.test(origin) ||
    ALLOWED_ORIGINS.includes(origin) ||
    ALLOWED_ORIGINS.includes('*');

  const allowOrigin = allow ? (origin || '*') : '';
  if (allowOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    res.setHeader('Vary', 'Origin');
  }
}

// ─── Server ────────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  setCors(req, res);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === '/events') {
    const user = authUser(req, url);
    if (!user) return send(res, 401, { error: 'Not signed in.' });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': req.headers.origin || '*',
      'Access-Control-Allow-Credentials': 'true',
    });
    res.write(`event: hello\ndata: ${JSON.stringify({ userId: user.id })}\n\n`);
    const client = { res, userId: user.id };
    sseClients.add(client);
    req.on('close', () => sseClients.delete(client));
    return;
  }

  // Health check for Render + the frontend's server probe
  if (pathname === '/health') {
    setCors(req, res);
    const dbOk = await dbReachable();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true, db: store.kind, dbOk,
      users: db.users.length, uptime: process.uptime(),
    }));
    return;
  }

  if (!pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found.' });

  const match = matchRoute(req.method, pathname);
  if (!match) return send(res, 404, { error: 'No such endpoint.' });

  let body = {};
  if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') {
    try { body = await readBody(req); }
    catch (err) { return send(res, err.status || 400, { error: err.message }); }
  }
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '';
  const user = authUser(req, url);
  try {
    await match.handler(req, res, body, user, token, match.params);
  } catch (err) {
    console.error('[api]', req.method, pathname, err);
    if (!res.headersSent) send(res, 500, { error: 'Unexpected server error.' });
  }
});

try {
  await load();
} catch (err) {
  console.error('[boot] could not load data from the store:', err.message);
  process.exit(1);
}

// ─── Keepalive ────────────────────────────────────────────────────────────────
// Render puts a free instance to sleep after about 15 minutes without traffic.
// A request to our own public URL counts as traffic, so this keeps the service
// warm while it is running. It cannot wake a sleeping instance; the GitHub
// Actions workflow in .github/workflows/keepalive.yml is the outside ping for that.
function startKeepalive() {
  const base = process.env.RENDER_EXTERNAL_URL || process.env.SELF_PING_URL || '';
  if (!base || process.env.SELF_PING === 'off') return;
  const url = `${base.replace(/\/+$/, '')}/health`;
  const minutes = Math.max(1, Number(process.env.SELF_PING_MINUTES) || 4);
  let pings = 0;
  const ping = async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      pings += 1;
      if (pings === 1) console.log(`[keepalive] first ping ok (${res.status})`);
      else if (!res.ok) console.warn(`[keepalive] ${url} answered ${res.status}`);
    } catch (err) {
      console.warn(`[keepalive] ping failed: ${err.message}`);
    }
  };
  setTimeout(ping, 20000);
  setInterval(ping, minutes * 60 * 1000).unref();
  console.log(`[keepalive] pinging ${url} every ${minutes}m`);
}

server.listen(PORT, () => {
  console.log(`bynd-tracker realtime server on http://localhost:${PORT} (store: ${store.kind}, seed: ${SEED_DEMO ? 'demo' : 'off'})`);
  startKeepalive();
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    try { await store.close(); } catch {}
    process.exit(0);
  });
}
