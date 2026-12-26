import type { User, Task, Project, DailyReport, Team } from '../types';

/** Can the user view a given department's team dashboard? */
export function canAccessTeamDashboard(user: User, department: string): boolean {
  if (user.role === 'ceo') return true;
  return user.department === department;
}

/** Which tasks can the user see?
 *  - CEO: all
 *  - Team lead: tasks in their department + tasks in projects they're a member of
 *  - Employee: tasks assigned to them + tasks in their department for shared projects they belong to
 */
export function visibleTasks(user: User, tasks: Task[]): Task[] {
  if (user.role === 'ceo') return tasks;
  if (user.role === 'team_lead') {
    return tasks.filter(t =>
      t.department === user.department ||
      t.assigneeIds.includes(user.id) ||
      (t.projectId && user.id && projectMemberCheck(t.projectId, user))
    );
  }
  // employee
  return tasks.filter(t =>
    t.assigneeIds.includes(user.id) ||
    (t.projectId && projectMemberCheck(t.projectId, user) && t.department === user.department) ||
    (t.projectId && projectMemberCheck(t.projectId, user) && t.assigneeIds.some(a => a === user.id))
  );
}

// projects registry is injected to avoid circular imports; simple in-memory map
let projectRegistry: Project[] = [];
export function registerProjects(projects: Project[]) {
  projectRegistry = projects;
}

function projectMemberCheck(projectId: string, user: User): boolean {
  const p = projectRegistry.find(pr => pr.id === projectId);
  if (!p) return false;
  return p.memberIds.includes(user.id) || p.departmentIds.includes(user.department);
}

/** Which tasks can the user link to a daily work report?
 *  - tasks assigned to them
 *  - tasks created inside a project they are part of (project member, or their department
 *    participates in the project) — so a lead or cofounder can report on project work they
 *    coordinate without being the assignee
 *  - cofounders: any task inside a project
 */
export function reportableTasks(user: User, tasks: Task[], projects: Project[]): Task[] {
  const byId = new Map(projects.map(p => [p.id, p]));
  const allowed = tasks.filter(t => {
    if (t.assigneeIds.includes(user.id)) return true;
    if (!t.projectId) return false;
    const project = byId.get(t.projectId);
    if (!project) return false;
    if (user.role === 'ceo') return true;
    return project.memberIds.includes(user.id) || project.departmentIds.includes(user.department);
  });
  // assigned work first, then nearest deadline
  return allowed.sort((a, b) => {
    const aMine = a.assigneeIds.includes(user.id) ? 0 : 1;
    const bMine = b.assigneeIds.includes(user.id) ? 0 : 1;
    if (aMine !== bMine) return aMine - bMine;
    return +new Date(a.deadline) - +new Date(b.deadline);
  });
}

/** Which projects can the user see? */
export function visibleProjects(user: User, projects: Project[]): Project[] {
  if (user.role === 'ceo') return projects;
  return projects.filter(p =>
    p.departmentIds.includes(user.department) ||
    p.memberIds.includes(user.id)
  );
}

/** Can the user edit a task (change deadline, priority, assignment, status)? */
export function canEditTask(user: User, task: Task): boolean {
  if (user.role === 'ceo') return true;
  if (user.role === 'team_lead') return task.department === user.department;
  return false; // employees cannot modify deadlines/priorities
}

/** Can the user update task status / progress? */
export function canUpdateTaskStatus(user: User, task: Task): boolean {
  if (canEditTask(user, task)) return true;
  return task.assigneeIds.includes(user.id);
}

/** Which daily reports can the user see?
 *  - CEO: all
 *  - Team lead: reports of their department members
 *  - Employee: their own reports only
 */
export function visibleReports(user: User, reports: DailyReport[], users: User[]): DailyReport[] {
  if (user.role === 'ceo') return reports;
  const deptMemberIds = users.filter(u => u.department === user.department).map(u => u.id);
  if (user.role === 'team_lead') {
    return reports.filter(r => deptMemberIds.includes(r.employeeId));
  }
  return reports.filter(r => r.employeeId === user.id);
}

/** Can the user review/approve a report? */
export function canReviewReport(user: User, report: DailyReport, users: User[]): boolean {
  if (user.role === 'ceo') return true;
  if (user.role === 'team_lead') {
    const employee = users.find(u => u.id === report.employeeId);
    return employee?.department === user.department;
  }
  return false;
}

/** Which employees can the user see? */
export function visibleUsers(user: User, users: User[]): User[] {
  if (user.role === 'ceo') return users;
  if (user.role === 'team_lead') {
    // own department + collaborators on shared projects
    const sharedProjectMembers = projectRegistry
      .filter(p => p.departmentIds.includes(user.department))
      .flatMap(p => p.memberIds);
    return users.filter(u =>
      u.department === user.department ||
      sharedProjectMembers.includes(u.id) ||
      u.id === user.id
    );
  }
  // employees: own department members (directory) + project collaborators
  const sharedProjectMembers = projectRegistry
    .filter(p => p.memberIds.includes(user.id) || p.departmentIds.includes(user.department))
    .flatMap(p => p.memberIds);
  return users.filter(u =>
    u.department === user.department ||
    sharedProjectMembers.includes(u.id) ||
    u.id === user.id
  );
}

/** Landing route after login by role */
export function homeRouteFor(user: User): string {
  return '/dashboard';
}
