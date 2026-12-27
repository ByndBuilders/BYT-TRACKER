import React, { createContext, useContext, useCallback, useEffect, useRef } from 'react';
import type {
  Task, DailyReport, Notification, Project, Team, User, ActivityEvent,
  TaskPriority, TaskStatus, ReviewStatus, Ticket, TicketKind, TicketStatus,
} from '../types';
import { api } from '../lib/api';
import type { Snapshot } from '../lib/api';

export interface TaskInput {
  title: string; description?: string; department: string; projectId?: string;
  assigneeIds: string[]; priority?: TaskPriority; startDate?: string; deadline: string;
  estimatedHours?: number; category?: string; referenceLinks?: string[];
  instructions?: string;
  /** A bigger task in the same project that this one is a piece of. */
  parentTaskId?: string;
  /** Mail the assignees about it, when a mail sender is configured. */
  emailAssignees?: boolean;
}

export interface ProjectInput {
  title: string; description?: string; departmentIds: string[]; deadline: string;
}

export interface ReportInput {
  workedOn: string; taskIds?: string[]; accomplishments: string; pending?: string;
  tomorrowPlan?: string; hasBlocker?: boolean; blockerDescription?: string;
  hoursSpent?: number; evidences?: DailyReport['evidences']; additionalComments?: string;
  isDraft?: boolean; date?: string;
}

export interface TeamInput {
  name: string; description?: string; leadId?: string; memberIds?: string[];
}

export interface UserInput {
  name: string; email: string; designation: string; department: string;
  role?: 'employee' | 'team_lead' | 'ceo'; managerId?: string; joinDate?: string;
  /** Set by an owner when creating the account; the person signs in with it. */
  password?: string;
}

interface AppContextValue {
  // state
  tasks: Task[];
  reports: DailyReport[];
  tickets: Ticket[];
  notifications: Notification[];
  projects: Project[];
  teams: Team[];
  users: User[];
  activityFeed: ActivityEvent[];
  connected: boolean;
  // sync
  hydrate: () => Promise<void>;
  applySnapshot: (snapshot: Snapshot) => void;
  clearLocal: () => void;
  setConnected: (v: boolean) => void;
  // notifications
  getNotificationsForUser: (userId: string) => Notification[];
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: (userId: string) => Promise<void>;
  // tasks
  createTask: (input: TaskInput) => Promise<{ task: Task; email?: { sent: number; skipped?: string } } | null>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  addTaskComment: (id: string, content: string) => Promise<void>;
  // projects
  createProject: (input: ProjectInput) => Promise<Project | null>;
  /** Add several unassigned tasks to a project in one go. */
  addProjectTasks: (projectId: string, titles: string[]) => Promise<Task[]>;
  updateProject: (id: string, patch: Partial<Project>) => Promise<void>;
  addProjectDiscussion: (id: string, content: string) => Promise<void>;
  // reports
  submitReport: (input: ReportInput) => Promise<DailyReport | null>;
  /** Author edits their own report and sends it for review again after changes were requested. */
  resubmitReport: (id: string, input: ReportInput) => Promise<DailyReport | null>;
  reviewReport: (id: string, patch: { status?: ReviewStatus; feedback?: string }) => Promise<void>;
  deleteReport: (id: string) => Promise<void>;
  // requests raised from a task
  raiseTicket: (input: { taskId?: string; title: string; details?: string; kind?: TicketKind }) => Promise<Ticket | null>;
  updateTicket: (id: string, patch: { status?: TicketStatus; resolutionNote?: string }) => Promise<void>;
  // teams
  createTeam: (input: TeamInput) => Promise<Team | null>;
  updateTeam: (id: string, patch: Partial<Team>) => Promise<void>;
  deleteTeam: (id: string) => Promise<void>;
  // users
  createUser: (input: UserInput) => Promise<User | null>;
  resetPassword: (id: string, password: string) => Promise<void>;
  updateUser: (id: string, patch: Partial<User>) => Promise<void>;
}

const emptySnapshot: Snapshot = {
  users: [], teams: [], tasks: [], projects: [], reports: [], tickets: [], notifications: [], activityFeed: [], me: null,
};

const AppContext = createContext<AppContextValue>({} as AppContextValue);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = React.useState<Snapshot>(emptySnapshot);
  const [connected, setConnected] = React.useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const applySnapshot = useCallback((snapshot: Snapshot) => {
    setState({
      users: snapshot.users ?? [],
      teams: snapshot.teams ?? [],
      tasks: snapshot.tasks ?? [],
      projects: snapshot.projects ?? [],
      reports: snapshot.reports ?? [],
      tickets: (snapshot.tickets ?? []) as Ticket[],
      notifications: snapshot.notifications ?? [],
      activityFeed: snapshot.activityFeed ?? [],
      me: snapshot.me ?? null,
    });
  }, []);

  const hydrate = useCallback(async () => {
    try {
      const snap = await api<Snapshot>('/api/bootstrap');
      applySnapshot(snap);
    } catch { /* auth layer handles 401 */ }
  }, [applySnapshot]);

  const clearLocal = useCallback(() => setState(emptySnapshot), []);

  // keep client clocks of unread badge fresh when window regains focus
  useEffect(() => {
    const onFocus = () => { hydrate(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [hydrate]);

  const mutate = useCallback(async (path: string, method: string, body?: unknown) => {
    try {
      const res = await api<any>(path, { method, body });
      if (res?.snapshot) applySnapshot(res.snapshot);
      return res ?? null;
    } catch (err: any) {
      throw err;
    }
  }, [applySnapshot]);

  // ── notifications ──
  const getNotificationsForUser = useCallback((userId: string) =>
    state.notifications.filter(n => n.userId === userId), [state.notifications]);

  const markNotificationRead = useCallback(async (notifId: string) => {
    setState(prev => ({ ...prev, notifications: prev.notifications.map(n => n.id === notifId ? { ...n, read: true } : n) }));
    await mutate('/api/notifications/read', 'POST', { ids: [notifId] }).catch(() => {});
  }, [mutate]);

  const markAllNotificationsRead = useCallback(async (userId: string) => {
    setState(prev => ({ ...prev, notifications: prev.notifications.map(n => n.userId === userId ? { ...n, read: true } : n) }));
    await mutate('/api/notifications/read', 'POST', { all: true }).catch(() => {});
  }, [mutate]);

  // ── tasks ──
  const createTask = useCallback(async (input: TaskInput) => {
    try {
      const res = await mutate('/api/tasks', 'POST', input);
      if (!res?.task) return null;
      return { task: res.task as Task, email: res.email as { sent: number; skipped?: string } | undefined };
    } catch { return null; }
  }, [mutate]);

  const updateTask = useCallback(async (id: string, patch: Partial<Task>) => {
    try { await mutate(`/api/tasks/${id}`, 'PATCH', patch); } catch {}
  }, [mutate]);

  const addTaskComment = useCallback(async (id: string, content: string) => {
    try { await mutate(`/api/tasks/${id}/comments`, 'POST', { content }); } catch {}
  }, [mutate]);

  // ── projects ──
  const createProject = useCallback(async (input: ProjectInput) => {
    try { const res = await mutate('/api/projects', 'POST', input); return res?.project ?? null; }
    catch { return null; }
  }, [mutate]);

  const addProjectTasks = useCallback(async (projectId: string, titles: string[]) => {
    try { const res = await mutate(`/api/projects/${projectId}/tasks`, 'POST', { titles }); return res?.tasks ?? []; }
    catch { return []; }
  }, [mutate]);

  const updateProject = useCallback(async (id: string, patch: Partial<Project>) => {
    try { await mutate(`/api/projects/${id}`, 'PATCH', patch); } catch {}
  }, [mutate]);

  const addProjectDiscussion = useCallback(async (id: string, content: string) => {
    try { await mutate(`/api/projects/${id}/discussions`, 'POST', { content }); } catch {}
  }, [mutate]);

  // ── reports ──
  const submitReport = useCallback(async (input: ReportInput) => {
    try { const res = await mutate('/api/reports', 'POST', { report: input }); return res?.report ?? null; }
    catch { return null; }
  }, [mutate]);

  const resubmitReport = useCallback(async (id: string, input: ReportInput) => {
    // The server's message matters here (already approved, already waiting), so it is not swallowed.
    const res = await mutate(`/api/reports/${id}/resubmit`, 'POST', { report: input });
    return res?.report ?? null;
  }, [mutate]);

  const reviewReport = useCallback(async (id: string, patch: { status?: ReviewStatus; feedback?: string }) => {
    try { await mutate(`/api/reports/${id}`, 'PATCH', patch); } catch {}
  }, [mutate]);

  const deleteReport = useCallback(async (id: string) => {
    await mutate(`/api/reports/${id}`, 'DELETE');
  }, [mutate]);

  // ── requests ──
  const raiseTicket = useCallback(async (input: { taskId?: string; title: string; details?: string; kind?: TicketKind }) => {
    const res = await mutate('/api/tickets', 'POST', input);
    return res?.ticket ?? null;
  }, [mutate]);

  const updateTicket = useCallback(async (id: string, patch: { status?: TicketStatus; resolutionNote?: string }) => {
    await mutate(`/api/tickets/${id}`, 'PATCH', patch);
  }, [mutate]);

  // ── teams ──
  const createTeam = useCallback(async (input: TeamInput) => {
    try { const res = await mutate('/api/teams', 'POST', input); return res?.team ?? null; }
    catch { return null; }
  }, [mutate]);

  const updateTeam = useCallback(async (id: string, patch: Partial<Team>) => {
    try { await mutate(`/api/teams/${id}`, 'PATCH', patch); } catch {}
  }, [mutate]);

  const deleteTeam = useCallback(async (id: string) => {
    try { await mutate(`/api/teams/${id}`, 'DELETE'); } catch {}
  }, [mutate]);

  // ── users ──
  const createUser = useCallback(async (input: UserInput) => {
    // Let the server's message reach the caller (duplicate email, weak password, ...)
    const res = await mutate('/api/users', 'POST', input);
    return res?.user ?? null;
  }, [mutate]);

  const resetPassword = useCallback(async (id: string, password: string) => {
    // Let the server's message reach the caller (too short, not allowed, ...)
    await mutate(`/api/users/${id}/password`, 'POST', { password });
  }, [mutate]);

  const updateUser = useCallback(async (id: string, patch: Partial<User>) => {
    try { await mutate(`/api/users/${id}`, 'PATCH', patch); } catch {}
  }, [mutate]);

  const value: AppContextValue = {
    tasks: state.tasks,
    reports: state.reports,
    tickets: state.tickets,
    notifications: state.notifications,
    projects: state.projects,
    teams: state.teams,
    users: state.users,
    activityFeed: state.activityFeed,
    connected,
    hydrate, applySnapshot, clearLocal, setConnected,
    getNotificationsForUser, markNotificationRead, markAllNotificationsRead,
    createTask, updateTask, addTaskComment,
    createProject, addProjectTasks, updateProject, addProjectDiscussion,
    submitReport, resubmitReport, reviewReport, deleteReport,
    raiseTicket, updateTicket,
    createTeam, updateTeam, deleteTeam,
    createUser, updateUser, resetPassword,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => useContext(AppContext);
