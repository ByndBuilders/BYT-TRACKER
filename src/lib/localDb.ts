/**
 * Client-side database for Netlify / static deployments.
 * Persists everything in localStorage. Mirrors the server's permission model.
 * When the real server is reachable, this module is never called.
 */
import type {
  Ticket, User, Team, Task, Project, DailyReport, Notification, ActivityEvent } from '../types';

const KEY = 'bynd_localdb';

function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 11)}_${Date.now().toString(36)}`;
}
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const initials = (name: string) => name.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);

function hashSimple(password: string, salt: string): string {
  // Not cryptographic — just obfuscation for localStorage prototype
  let h = 5381;
  const str = password + salt;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h) ^ str.charCodeAt(i);
  return (h >>> 0).toString(16).padStart(8, '0');
}

interface LocalDB {
  users: (User & { _salt: string; _hash: string })[];
  teams: Team[];
  tasks: Task[];
  projects: Project[];
  reports: DailyReport[];
  tickets: Ticket[];
  notifications: Notification[];
  activityFeed: ActivityEvent[];
  tokens: Record<string, string>;
}

function emptyDb(): LocalDB {
  return { users: [], teams: [], tasks: [], projects: [], reports: [], tickets: [], notifications: [], activityFeed: [], tokens: {} };
}

function load(): LocalDB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...emptyDb(), ...JSON.parse(raw) };
  } catch {}
  return emptyDb();
}

function save(db: LocalDB) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
}

function seedCofounders(db: LocalDB) {
  if (db.users.length) return;
  const cofounders = [
    { id: 'cof1', name: 'Arjun Mehta', email: 'cofounder-1@startup.com' },
    { id: 'cof2', name: 'Diya Kapoor', email: 'cofounder-2@startup.com' },
    { id: 'cof3', name: 'Kabir Nair', email: 'cofounder-3@startup.com' },
  ];
  for (const c of cofounders) {
    const salt = Math.random().toString(36).slice(2);
    db.users.push({
      id: c.id, name: c.name, email: c.email,
      _salt: salt, _hash: hashSimple('demo123', salt),
      role: 'ceo', department: 'Operations', designation: 'Cofounder',
      avatar: initials(c.name), joinDate: today(), active: true,
    });
  }
  save(db);
}

function sanitize(u: LocalDB['users'][0]): User {
  const { _salt, _hash, ...safe } = u;
  return safe;
}

type ApiResponse = { status: number; data: any };
type Snap = {
  users: User[]; teams: Team[]; tasks: Task[]; projects: Project[];
  reports: DailyReport[]; tickets: Ticket[]; notifications: Notification[]; activityFeed: ActivityEvent[]; me: User | null;
};

function snapshotFor(db: LocalDB, userId: string): Snap {
  const me = db.users.find(u => u.id === userId);
  return {
    users: db.users.map(sanitize),
    teams: db.teams,
    tasks: db.tasks,
    projects: db.projects,
    reports: db.reports,
    tickets: db.tickets,
    notifications: db.notifications.filter(n => n.userId === userId),
    activityFeed: db.activityFeed,
    me: me ? sanitize(me) : null,
  };
}

function notify(db: LocalDB, userId: string, type: Notification['type'], title: string, message: string, related?: { id: string; type: Notification['relatedType'] }) {
  const n: Notification = {
    id: uid('n'), userId, type, title, message, read: false, createdAt: now(),
    relatedId: related?.id, relatedType: related?.type,
  };
  db.notifications.unshift(n);
}

function activity(db: LocalDB, actorId: string, type: ActivityEvent['type'], description: string, relatedId?: string) {
  db.activityFeed.unshift({ id: uid('a'), type, actorId, description, createdAt: now(), relatedId });
  if (db.activityFeed.length > 200) db.activityFeed.length = 200;
}

function userFromToken(db: LocalDB, token: string | null): LocalDB['users'][0] | null {
  if (!token) return null;
  const userId = db.tokens[token];
  return userId ? (db.users.find(u => u.id === userId) ?? null) : null;
}

// ─── Public handler ───────────────────────────────────────────────────────────
export function localApiCall(path: string, method: string, body: any, token: string | null): ApiResponse {
  const db = load();
  seedCofounders(db);

  const user = userFromToken(db, token);

  // ── auth/signup ──
  if (path === '/api/auth/signup' && method === 'POST') {
    const { name, email, password, department, designation, role } = body;
    if (!name || !email || !password) return { status: 400, data: { error: 'Name, email and password are required.' } };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { status: 400, data: { error: 'Please enter a valid email address.' } };
    // Check duplicate BEFORE password length so the right status code is returned
    if (db.users.some(u => u.email.toLowerCase() === email.toLowerCase()))
      return { status: 409, data: { error: 'An account with this email already exists. Try signing in instead.' } };
    if (String(password).length < 6) return { status: 400, data: { error: 'Password must be at least 6 characters.' } };
    const safeRole = role === 'team_lead' ? 'team_lead' : 'employee';
    const dept = String(department || '').trim() || 'General';
    const team = db.teams.find(t => t.name.toLowerCase() === dept.toLowerCase());
    const salt = Math.random().toString(36).slice(2);
    const newUser = {
      id: uid('u'), name: String(name).trim(), email: String(email).trim().toLowerCase(),
      _salt: salt, _hash: hashSimple(password, salt),
      role: safeRole as User['role'], department: team ? team.name : dept,
      designation: String(designation || 'Team Member').trim(),
      avatar: initials(name), joinDate: today(), active: true,
    };
    db.users.push(newUser);
    if (team && !team.memberIds.includes(newUser.id)) team.memberIds.push(newUser.id);
    notify(db, newUser.id, 'added_to_project', 'Welcome to byt tracker', 'Your account is ready. You can now view your dashboard and submit daily updates.');
    db.users.filter(u => u.role === 'ceo').forEach(cf => {
      if (cf.id !== newUser.id) notify(db, cf.id, 'report_submitted', 'New signup', `${newUser.name} (${newUser.department}) created an account.`);
    });
    const newToken = uid('tok');
    db.tokens[newToken] = newUser.id;
    save(db);
    return { status: 200, data: { token: newToken, user: sanitize(newUser), snapshot: snapshotFor(db, newUser.id) } };
  }

  // ── auth/login ──
  if (path === '/api/auth/login' && method === 'POST') {
    const { email, password } = body;
    const found = db.users.find(u => u.email.toLowerCase() === String(email || '').toLowerCase());
    if (!found || hashSimple(String(password || ''), found._salt) !== found._hash)
      return { status: 401, data: { error: 'Incorrect email or password.' } };
    if (!found.active)
      return { status: 403, data: { error: 'This account has been deactivated. Contact a cofounder.' } };
    const newToken = uid('tok');
    db.tokens[newToken] = found.id;
    save(db);
    return { status: 200, data: { token: newToken, user: sanitize(found), snapshot: snapshotFor(db, found.id) } };
  }

  // ── auth/logout ──
  if (path === '/api/auth/logout' && method === 'POST') {
    if (token) delete db.tokens[token];
    save(db);
    return { status: 200, data: { ok: true } };
  }

  // ── /api/me ──
  if (path === '/api/me' && method === 'GET') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    return { status: 200, data: { user: sanitize(user), snapshot: snapshotFor(db, user.id) } };
  }

  // ── /api/bootstrap ──
  if (path === '/api/bootstrap' && method === 'GET') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    return { status: 200, data: snapshotFor(db, user.id) };
  }

  // ── notifications/read ──
  if (path === '/api/notifications/read' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (body.all) db.notifications.forEach(n => { if (n.userId === user.id) n.read = true; });
    else (body.ids || []).forEach((id: string) => {
      const n = db.notifications.find(x => x.id === id && x.userId === user.id);
      if (n) n.read = true;
    });
    save(db);
    return { status: 200, data: { ok: true, snapshot: snapshotFor(db, user.id) } };
  }

  // ── tasks POST ──
  if (path === '/api/tasks' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role === 'employee') return { status: 403, data: { error: 'Only cofounders and team leads can create tasks.' } };
    const { title, description, department, projectId, assigneeIds, priority, startDate, deadline, estimatedHours, category, referenceLinks, instructions, parentTaskId, emailAssignees } = body;
    if (!title || !deadline || !department) return { status: 400, data: { error: 'Title, department and deadline are required.' } };
    let parent: Task | undefined;
    if (parentTaskId) {
      parent = db.tasks.find(t => t.id === parentTaskId);
      if (!parent) return { status: 400, data: { error: 'That parent task no longer exists.' } };
      if (parent.projectId && projectId && parent.projectId !== projectId)
        return { status: 400, data: { error: 'A sub-task has to sit in the same project as the task it belongs to.' } };
    }
    if (user.role === 'team_lead' && department !== user.department)
      return { status: 403, data: { error: 'Team leads can only create tasks for their own department.' } };
    const assignees: string[] = Array.isArray(assigneeIds) ? assigneeIds.filter((id: string) => db.users.find(u => u.id === id)) : [];
    // A task inside a project can start unassigned; one with no project still needs someone.
    if (!assignees.length && !projectId) return { status: 400, data: { error: 'Assign at least one person.' } };
    const task: Task = {
      id: uid('task'), title: String(title).trim(),
      description: String(description || 'No description provided.'),
      department, projectId: projectId || parent?.projectId || undefined,
      parentTaskId: parent ? parent.id : undefined,
      assigneeIds: assignees, creatorId: user.id,
      priority: priority || 'medium', status: 'todo',
      startDate: startDate || today(), deadline,
      estimatedHours: Number(estimatedHours) || 8, category: category || 'General',
      referenceLinks: Array.isArray(referenceLinks) ? referenceLinks : [],
      attachments: [], instructions: instructions || undefined, comments: [],
      createdAt: now(), updatedAt: now(),
    };
    db.tasks.unshift(task);
    activity(db, user.id, 'task_update', `${user.name} created task "${task.title}"`, task.id);
    assignees.forEach((id: string) => {
      if (id !== user.id) notify(db, id, 'task_assigned', 'New task assigned', `${user.name} assigned you "${task.title}". Deadline: ${task.deadline}.`, { id: task.id, type: 'task' });
    });
    save(db);
    // There is no mail sender in the browser build; say so instead of pretending.
    const email = emailAssignees ? { sent: 0, skipped: 'local_mode' } : undefined;
    return { status: 200, data: { task, email, snapshot: snapshotFor(db, user.id) } };
  }

  // ── tasks PATCH ──
  const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch && method === 'PATCH') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const task = db.tasks.find(t => t.id === taskMatch[1]);
    if (!task) return { status: 404, data: { error: 'Task not found.' } };
    const isAssignee = task.assigneeIds.includes(user.id);
    const canManage = user.role === 'ceo' || (user.role === 'team_lead' && task.department === user.department);
    if (!canManage && !isAssignee) return { status: 403, data: { error: 'You cannot modify this task.' } };
    for (const key of ['deadline', 'priority', 'assigneeIds', 'department', 'projectId']) {
      if (key in body && !canManage) return { status: 403, data: { error: `Only cofounders or your team lead can change the ${key}.` } };
    }
    const before = { status: task.status };
    const beforeAssignees = [...task.assigneeIds];
    // Same rule as the server: complete means "send for review" for everyone, and only a
    // cofounder closing a task that is already in review reaches Completed.
    const closingForReal = body.status === 'completed' && task.status === 'in_review' && user.role === 'ceo';
    if (body.status === 'completed' && !closingForReal) body.status = 'in_review';
    ['title', 'description', 'status', 'priority', 'deadline', 'startDate', 'estimatedHours', 'category', 'referenceLinks', 'attachments', 'instructions', 'assigneeIds', 'projectId', 'parentTaskId'].forEach(k => { if (k in body) (task as any)[k] = body[k]; });
    task.updatedAt = now();
    if (body.status && body.status !== before.status) {
      activity(db, user.id, 'task_update', `${user.name} moved "${task.title}" to ${body.status.replace(/_/g, ' ')}`, task.id);
      task.assigneeIds.forEach((id: string) => {
        if (id !== user.id) notify(db, id, body.status === 'completed' ? 'task_completed' : 'task_assigned', body.status === 'completed' ? 'Task completed' : 'Status changed', `${user.name} moved "${task.title}" to ${body.status.replace(/_/g, ' ')}.`, { id: task.id, type: 'task' });
      });
    }
    if (body.status === 'in_review' && before.status !== 'in_review') {
      activity(db, user.id, 'task_update', `${user.name} submitted "${task.title}" for review`, task.id);
      db.users.filter((u: User) => u.role === 'ceo' && u.active && u.id !== user.id).forEach((cf: User) =>
        notify(db, cf.id, 'task_update', 'Task ready to close', `${user.name} marked "${task.title}" complete. It is waiting for a cofounder to close it.`, { id: task.id, type: 'task' }));
    }
    if ('assigneeIds' in body) {
      const added = task.assigneeIds.filter((id: string) => !beforeAssignees.includes(id));
      if (added.length) {
        activity(db, user.id, 'task_update', `${user.name} assigned "${task.title}"`, task.id);
        added.forEach((id: string) => {
          if (id !== user.id) notify(db, id, 'task_assigned', 'Task assigned to you', `${user.name} assigned you "${task.title}". Deadline: ${task.deadline}.`, { id: task.id, type: 'task' });
        });
      }
    }
    if ('deadline' in body) {
      task.assigneeIds.forEach((id: string) => {
        if (id !== user.id) notify(db, id, 'deadline_changed', 'Deadline changed', `The deadline for "${task.title}" is now ${body.deadline}.`, { id: task.id, type: 'task' });
      });
    }
    save(db);
    return { status: 200, data: { task, snapshot: snapshotFor(db, user.id) } };
  }

  // ── task comments ──
  const commentMatch = path.match(/^\/api\/tasks\/([^/]+)\/comments$/);
  if (commentMatch && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const task = db.tasks.find(t => t.id === commentMatch[1]);
    if (!task) return { status: 404, data: { error: 'Task not found.' } };
    const content = String(body.content || '').trim();
    if (!content) return { status: 400, data: { error: 'Comment cannot be empty.' } };
    task.comments.push({ id: uid('c'), authorId: user.id, content, createdAt: now() });
    task.updatedAt = now();
    task.assigneeIds.forEach((id: string) => {
      if (id !== user.id) notify(db, id, 'new_comment', 'New comment', `${user.name} commented on "${task.title}": ${content.slice(0, 60)}${content.length > 60 ? '…' : ''}`, { id: task.id, type: 'task' });
    });
    save(db);
    return { status: 200, data: { task, snapshot: snapshotFor(db, user.id) } };
  }

  // ── projects POST ──
  if (path === '/api/projects' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role !== 'ceo') return { status: 403, data: { error: 'Only cofounders can create projects.' } };
    const { title, description, departmentIds, deadline } = body;
    if (!title || !deadline || !Array.isArray(departmentIds) || !departmentIds.length)
      return { status: 400, data: { error: 'Title, participating departments and deadline are required.' } };
    const members = new Set<string>([user.id]);
    db.users.forEach(u => { if (departmentIds.includes(u.department) && u.role !== 'ceo') members.add(u.id); });
    const project: Project = {
      id: uid('proj'), title: String(title).trim(), description: String(description || 'No description provided.'),
      ownerId: user.id, departmentIds, memberIds: [...members], status: 'active',
      startDate: today(), deadline, milestones: [], taskIds: [], discussions: [], sharedFiles: [],
      createdAt: now(), isCrossTeam: departmentIds.length > 1,
    };
    db.projects.unshift(project);
    activity(db, user.id, 'collaboration', `${user.name} created project "${project.title}"`, project.id);
    project.memberIds.forEach((id: string) => { if (id !== user.id) notify(db, id, 'added_to_project', 'Added to project', `You were added to "${project.title}".`, { id: project.id, type: 'project' }); });
    save(db);
    return { status: 200, data: { project, snapshot: snapshotFor(db, user.id) } };
  }

  // ── project tasks POST (bulk, unassigned) ──
  const projTasksMatch = path.match(/^\/api\/projects\/([^/]+)\/tasks$/);
  if (projTasksMatch && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role === 'employee') return { status: 403, data: { error: 'Only cofounders and team leads can create tasks.' } };
    const project = db.projects.find(p => p.id === projTasksMatch[1]);
    if (!project) return { status: 404, data: { error: 'Project not found.' } };
    if (!project.memberIds.includes(user.id) && user.role !== 'ceo')
      return { status: 403, data: { error: 'You are not a member of this project.' } };
    const titles = (Array.isArray(body.titles) ? body.titles : [])
      .map((t: string) => String(t || '').trim()).filter(Boolean);
    if (!titles.length) return { status: 400, data: { error: 'Add at least one task title.' } };
    if (titles.length > 40) return { status: 400, data: { error: 'Add 40 tasks at a time at most.' } };
    const department = user.role === 'team_lead' && project.departmentIds.includes(user.department)
      ? user.department
      : (project.departmentIds[0] || user.department);
    const deadline = body.deadline || project.deadline;
    const created: Task[] = titles.map((title: string) => ({
      id: uid('task'), title, description: 'No description provided.',
      department, projectId: project.id, assigneeIds: [], creatorId: user.id,
      priority: 'medium' as const, status: 'todo' as const,
      startDate: today(), deadline,
      estimatedHours: 8, category: 'General',
      referenceLinks: [], attachments: [], comments: [],
      createdAt: now(), updatedAt: now(),
    }));
    [...created].reverse().forEach(t => {
      db.tasks.unshift(t);
      if (!project.taskIds.includes(t.id)) project.taskIds.push(t.id);
    });
    activity(db, user.id, 'task_update',
      `${user.name} added ${created.length} task${created.length === 1 ? '' : 's'} to "${project.title}"`, project.id);
    save(db);
    return { status: 200, data: { tasks: created, snapshot: snapshotFor(db, user.id) } };
  }

  // ── projects PATCH ──
  const projMatch = path.match(/^\/api\/projects\/([^/]+)$/);
  if (projMatch && method === 'PATCH') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const project = db.projects.find(p => p.id === projMatch[1]);
    if (!project) return { status: 404, data: { error: 'Project not found.' } };
    if (user.role !== 'ceo' && user.id !== project.ownerId) return { status: 403, data: { error: 'Only cofounders or the project owner can edit this project.' } };
    ['title', 'description', 'status', 'deadline', 'departmentIds', 'memberIds', 'milestones', 'isCrossTeam', 'taskIds'].forEach(k => { if (k in body) (project as any)[k] = body[k]; });
    if (Array.isArray(body.departmentIds)) project.isCrossTeam = body.departmentIds.length > 1;
    save(db);
    return { status: 200, data: { project, snapshot: snapshotFor(db, user.id) } };
  }

  // ── project discussions ──
  const discMatch = path.match(/^\/api\/projects\/([^/]+)\/discussions$/);
  if (discMatch && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const project = db.projects.find(p => p.id === discMatch[1]);
    if (!project) return { status: 404, data: { error: 'Project not found.' } };
    if (!project.memberIds.includes(user.id) && user.role !== 'ceo') return { status: 403, data: { error: 'You are not a member of this project.' } };
    const content = String(body.content || '').trim();
    if (!content) return { status: 400, data: { error: 'Message cannot be empty.' } };
    project.discussions.push({ id: uid('d'), authorId: user.id, content, createdAt: now() });
    save(db);
    return { status: 200, data: { project, snapshot: snapshotFor(db, user.id) } };
  }

  // ── reports POST ──
  if (path === '/api/reports' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const r = body.report || body;
    if (!r.workedOn || !r.accomplishments) return { status: 400, data: { error: 'Work summary and accomplishments are required.' } };
    const report: DailyReport = {
      id: uid('dr'), employeeId: user.id, date: r.date || today(),
      workedOn: String(r.workedOn), taskIds: Array.isArray(r.taskIds) ? r.taskIds : [],
      accomplishments: String(r.accomplishments), pending: String(r.pending || ''),
      tomorrowPlan: String(r.tomorrowPlan || ''), hasBlocker: !!r.hasBlocker,
      blockerDescription: r.blockerDescription || undefined, hoursSpent: Number(r.hoursSpent) || 0,
      evidences: Array.isArray(r.evidences) ? r.evidences : [],
      additionalComments: r.additionalComments || undefined, status: 'pending',
      submittedAt: now(), isDraft: !!r.isDraft,
    };
    db.reports.unshift(report);
    if (!report.isDraft) {
      activity(db, user.id, 'submission', `${user.name} submitted a daily work report`, report.id);
      db.users.filter(u => u.role === 'ceo').forEach(cf => {
        if (cf.id !== user.id) notify(db, cf.id, 'report_submitted', 'Daily report submitted', `${user.name} (${user.department}) submitted today's work report.`, { id: report.id, type: 'report' });
      });
      const lead = db.users.find(u => u.role === 'team_lead' && u.department === user.department);
      if (lead && lead.id !== user.id) notify(db, lead.id, 'report_submitted', 'Daily report submitted', `${user.name} submitted today's report for your review.`, { id: report.id, type: 'report' });
    }
    save(db);
    return { status: 200, data: { report, snapshot: snapshotFor(db, user.id) } };
  }

  // ── reports PATCH (review) ──
  const repMatch = path.match(/^\/api\/reports\/([^/]+)$/);
  if (repMatch && method === 'PATCH') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const report = db.reports.find(x => x.id === repMatch[1]);
    if (!report) return { status: 404, data: { error: 'Report not found.' } };
    const employee = db.users.find(u => u.id === report.employeeId);
    const canReview = user.role === 'ceo' || (user.role === 'team_lead' && employee?.department === user.department);
    if (!canReview) return { status: 403, data: { error: 'Only cofounders or the team lead can review reports.' } };
    if (body.status) report.status = body.status;
    if ('feedback' in body) (report as any).feedback = body.feedback;
    (report as any).reviewedBy = user.id;
    notify(db, report.employeeId, body.status === 'approved' ? 'work_approved' : 'changes_requested', body.status === 'approved' ? 'Report approved' : 'Changes requested', `${user.name} ${body.status === 'approved' ? 'approved' : 'requested changes on'} your daily report.${body.feedback ? ` Feedback: ${body.feedback}` : ''}`, { id: report.id, type: 'report' });
    save(db);
    return { status: 200, data: { report, snapshot: snapshotFor(db, user.id) } };
  }

  // ── reports DELETE ──
  const repDelMatch = path.match(/^\/api\/reports\/([^/]+)$/);
  if (repDelMatch && method === 'DELETE') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const index = db.reports.findIndex(x => x.id === repDelMatch[1]);
    if (index < 0) return { status: 404, data: { error: 'Report not found.' } };
    const report = db.reports[index];
    const ownDraft = report.employeeId === user.id && report.isDraft;
    if (user.role !== 'ceo' && !ownDraft)
      return { status: 403, data: { error: 'Only a cofounder can delete a report.' } };
    const employee = db.users.find(u => u.id === report.employeeId);
    db.reports.splice(index, 1);
    activity(db, user.id, 'submission', `${user.name} deleted a daily report from ${employee?.name || 'an employee'}`, report.id);
    save(db);
    return { status: 200, data: { ok: true, snapshot: snapshotFor(db, user.id) } };
  }

  // ── reports resubmit (author, after changes were requested) ──
  const resubmitMatch = path.match(/^\/api\/reports\/([^/]+)\/resubmit$/);
  if (resubmitMatch && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const report = db.reports.find(x => x.id === resubmitMatch[1]);
    if (!report) return { status: 404, data: { error: 'Report not found.' } };
    if (report.employeeId !== user.id)
      return { status: 403, data: { error: 'Only the person who wrote this report can resubmit it.' } };
    const wasDraft = !!report.isDraft;
    if (!wasDraft && report.status === 'approved')
      return { status: 409, data: { error: 'This report is already approved, so there is nothing to resubmit.' } };
    if (!wasDraft && report.status === 'pending')
      return { status: 409, data: { error: 'This report is already waiting for review.' } };
    const r = body.report || body;
    if (!r.workedOn || !r.accomplishments)
      return { status: 400, data: { error: 'Work summary and accomplishments are required.' } };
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
    activity(db, user.id, 'submission',
      wasDraft
        ? `${user.name} submitted a daily work report`
        : `${user.name} resubmitted a daily work report after changes were requested`,
      report.id);
    const title = wasDraft ? 'Daily report submitted' : 'Report resubmitted';
    const line = wasDraft
      ? `${user.name} (${user.department}) submitted a work report for review.`
      : `${user.name} (${user.department}) resubmitted their work report after your changes. It is waiting for review again.`;
    db.users.filter(u => u.role === 'ceo').forEach(cf => {
      if (cf.id !== user.id) notify(db, cf.id, 'report_submitted', title, line, { id: report.id, type: 'report' });
    });
    const lead = db.users.find(u => u.role === 'team_lead' && u.department === user.department);
    if (lead && lead.id !== user.id) notify(db, lead.id, 'report_submitted', title, line, { id: report.id, type: 'report' });
    save(db);
    return { status: 200, data: { report, snapshot: snapshotFor(db, user.id) } };
  }

  // ── requests (tickets) ──
  if (path === '/api/tickets' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const { taskId, title, details, kind } = body;
    if (!title || !String(title).trim()) return { status: 400, data: { error: 'Say what you need in a line.' } };
    const task = taskId ? db.tasks.find(t => t.id === taskId) : null;
    if (taskId && !task) return { status: 404, data: { error: 'Task not found.' } };
    const ticket: Ticket = {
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
    activity(db, user.id, 'collaboration', `${user.name} raised a request${task ? ` on "${task.title}"` : ''}: ${ticket.title}`, ticket.id);
    const recipients = new Set<string>();
    if (task) {
      if (task.creatorId) recipients.add(task.creatorId);
      const lead = db.users.find(u => u.role === 'team_lead' && u.department === task.department);
      if (lead) recipients.add(lead.id);
    }
    db.users.filter(u => u.role === 'ceo' && u.active).forEach(u => recipients.add(u.id));
    recipients.delete(user.id);
    recipients.forEach((id: string) => notify(db, id, 'task_update', 'New request', `${user.name} raised "${ticket.title}"${task ? ` on "${task.title}"` : ''}.`, { id: ticket.id, type: 'ticket' }));
    save(db);
    return { status: 200, data: { ticket, snapshot: snapshotFor(db, user.id) } };
  }

  const ticketMatch = path.match(/^\/api\/tickets\/([^/]+)$/);
  if (ticketMatch && method === 'PATCH') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const ticket = db.tickets.find(t => t.id === ticketMatch[1]);
    if (!ticket) return { status: 404, data: { error: 'Request not found.' } };
    const task = ticket.taskId ? db.tasks.find(t => t.id === ticket.taskId) : null;
    const canClose = user.role === 'ceo' || ticket.raisedBy === user.id
      || (task && (task.creatorId === user.id || (user.role === 'team_lead' && task.department === user.department)));
    if (!canClose) return { status: 403, data: { error: 'Only the person who raised this, a cofounder or the task owner can close it.' } };
    if (body.status) ticket.status = body.status === 'resolved' ? 'resolved' : 'open';
    if ('resolutionNote' in body) ticket.resolutionNote = body.resolutionNote || undefined;
    if (ticket.status === 'resolved') { ticket.resolvedBy = user.id; ticket.resolvedAt = now(); }
    else { ticket.resolvedBy = undefined; ticket.resolvedAt = undefined; }
    activity(db, user.id, 'collaboration', `${user.name} ${ticket.status === 'resolved' ? 'resolved' : 'reopened'} the request "${ticket.title}"`, ticket.id);
    if (ticket.raisedBy !== user.id) {
      notify(db, ticket.raisedBy, 'task_update', ticket.status === 'resolved' ? 'Request resolved' : 'Request reopened', `${user.name} ${ticket.status === 'resolved' ? 'resolved' : 'reopened'} your request "${ticket.title}".${ticket.resolutionNote ? ` ${ticket.resolutionNote}` : ''}`, { id: ticket.id, type: 'ticket' });
    }
    save(db);
    return { status: 200, data: { ticket, snapshot: snapshotFor(db, user.id) } };
  }

  // ── teams POST ──
  if (path === '/api/teams' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role !== 'ceo') return { status: 403, data: { error: 'Only cofounders can create team workspaces.' } };
    const { name, description, leadId, memberIds } = body;
    if (!name || !leadId) return { status: 400, data: { error: 'Team name and team lead are required.' } };
    if (db.teams.some(t => t.name.toLowerCase() === String(name).toLowerCase()))
      return { status: 409, data: { error: 'A team workspace with this name already exists.' } };
    const lead = db.users.find(u => u.id === leadId);
    if (!lead) return { status: 400, data: { error: 'Team lead not found.' } };
    const members: string[] = Array.from(new Set([leadId, ...(Array.isArray(memberIds) ? memberIds : [])]));
    const team: Team = { id: uid('t'), name: String(name).trim(), description: String(description || 'No description.'), leadId, memberIds: members, createdAt: today() };
    db.teams.push(team);
    lead._salt = lead._salt; lead.role = 'team_lead';
    members.forEach(id => {
      const u = db.users.find(x => x.id === id);
      if (u) u.department = team.name;
      if (id !== user.id) notify(db, id, 'added_to_project', 'New workspace', `You now have access to the ${team.name} workspace.`, { id: team.id, type: 'project' });
    });
    save(db);
    return { status: 200, data: { team, snapshot: snapshotFor(db, user.id) } };
  }

  // ── teams PATCH ──
  const teamMatch = path.match(/^\/api\/teams\/([^/]+)$/);
  if (teamMatch && method === 'PATCH') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role !== 'ceo') return { status: 403, data: { error: 'Only cofounders can manage workspaces.' } };
    const team = db.teams.find(t => t.id === teamMatch[1]);
    if (!team) return { status: 404, data: { error: 'Team not found.' } };
    if ('name' in body && body.name && body.name !== team.name) {
      const old = team.name;
      team.name = String(body.name).trim();
      db.users.forEach(u => { if (u.department === old) u.department = team.name; });
      db.tasks.forEach(t => { if (t.department === old) t.department = team.name; });
      db.projects.forEach(p => { p.departmentIds = p.departmentIds.map(d => d === old ? team.name : d); });
    }
    if ('description' in body) team.description = body.description;
    if ('leadId' in body && body.leadId) {
      team.leadId = body.leadId;
      const lead = db.users.find(u => u.id === body.leadId);
      if (lead) { lead.role = 'team_lead'; lead.department = team.name; if (!team.memberIds.includes(lead.id)) team.memberIds.push(lead.id); }
    }
    if (Array.isArray(body.memberIds)) {
      const added = body.memberIds.filter((id: string) => !team.memberIds.includes(id));
      team.memberIds = Array.from(new Set([team.leadId, ...body.memberIds]));
      added.forEach((id: string) => {
        const u = db.users.find(x => x.id === id);
        if (u) u.department = team.name;
        if (id !== user.id) notify(db, id, 'added_to_project', 'Workspace access granted', `You were added to the ${team.name} workspace.`, { id: team.id, type: 'project' });
      });
    }
    save(db);
    return { status: 200, data: { team, snapshot: snapshotFor(db, user.id) } };
  }

  // ── teams DELETE ──
  if (teamMatch && method === 'DELETE') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role !== 'ceo') return { status: 403, data: { error: 'Only cofounders can delete workspaces.' } };
    const idx = db.teams.findIndex(t => t.id === teamMatch[1]);
    if (idx === -1) return { status: 404, data: { error: 'Team not found.' } };
    db.teams.splice(idx, 1);
    save(db);
    return { status: 200, data: { ok: true, snapshot: snapshotFor(db, user.id) } };
  }

  // ── users POST ──
  if (path === '/api/users' && method === 'POST') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    if (user.role !== 'ceo') return { status: 403, data: { error: 'Only cofounders can add employees.' } };
    const { name, email, designation, department, role: newRole, managerId, joinDate } = body;
    if (!name || !email || !designation || !department) return { status: 400, data: { error: 'Name, email, designation and department are required.' } };
    if (db.users.some(u => u.email.toLowerCase() === String(email).toLowerCase()))
      return { status: 409, data: { error: 'An account with this email already exists.' } };
    const salt = Math.random().toString(36).slice(2);
    const newUser = {
      id: uid('u'), name: String(name).trim(), email: String(email).trim().toLowerCase(),
      _salt: salt, _hash: hashSimple('demo123', salt),
      role: (newRole === 'team_lead' ? 'team_lead' : 'employee') as User['role'],
      department: String(department), designation: String(designation), avatar: initials(name),
      managerId: managerId || undefined, joinDate: joinDate || today(), active: true,
    };
    db.users.push(newUser);
    const team = db.teams.find(t => t.name.toLowerCase() === String(department).toLowerCase());
    if (team && !team.memberIds.includes(newUser.id)) team.memberIds.push(newUser.id);
    notify(db, newUser.id, 'added_to_project', 'Welcome to byt tracker', `${user.name} created your account. Sign in with your email and password demo123.`);
    save(db);
    return { status: 200, data: { user: sanitize(newUser), snapshot: snapshotFor(db, user.id) } };
  }

  // ── users PATCH ──
  const userMatch = path.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch && method === 'PATCH') {
    if (!user) return { status: 401, data: { error: 'Not signed in.' } };
    const target = db.users.find(u => u.id === userMatch[1]);
    if (!target) return { status: 404, data: { error: 'User not found.' } };
    const self = user.id === target.id;
    if (!self && user.role !== 'ceo') return { status: 403, data: { error: 'You can only edit your own profile.' } };
    if (!self) {
      ['name', 'designation', 'department', 'role', 'managerId', 'active', 'joinDate', 'email'].forEach(k => { if (k in body) (target as any)[k] = k === 'active' ? !!body.active : k === 'managerId' ? (body.managerId || undefined) : body[k]; });
    } else {
      if ('name' in body && body.name) target.name = String(body.name).trim();
      if ('designation' in body && body.designation) target.designation = String(body.designation);
      if ('role' in body || 'active' in body || 'department' in body) return { status: 403, data: { error: 'Role, department and status changes require a cofounder.' } };
    }
    save(db);
    return { status: 200, data: { user: sanitize(target), snapshot: snapshotFor(db, user.id) } };
  }

  return { status: 404, data: { error: 'No such endpoint.' } };
}
