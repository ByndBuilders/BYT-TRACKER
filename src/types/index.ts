export type UserRole = 'ceo' | 'team_lead' | 'employee';

/** Departments are free-form (workspaces can be created at runtime). */
export type Department = string;

export type TaskStatus =
  | 'backlog'
  | 'todo'
  | 'in_progress'
  | 'in_review'
  | 'completed';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type ReviewStatus = 'pending' | 'approved' | 'changes_requested';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: Department;
  designation: string;
  avatar: string;
  managerId?: string;
  joinDate: string;
  active: boolean;
}

export interface Team {
  id: string;
  name: Department;
  description: string;
  leadId: string;
  memberIds: string[];
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  department: Department;
  projectId?: string;
  assigneeIds: string[];
  creatorId: string;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string;
  deadline: string;
  estimatedHours: number;
  category: string;
  /** Set when this task is a piece of a bigger task in the same project. */
  parentTaskId?: string;
  referenceLinks: string[];
  attachments: Attachment[];
  instructions?: string;
  comments: Comment[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  departmentIds: Department[];
  memberIds: string[];
  status: 'active' | 'completed' | 'on_hold';
  startDate: string;
  deadline: string;
  milestones: Milestone[];
  taskIds: string[];
  discussions: Comment[];
  sharedFiles: Attachment[];
  createdAt: string;
  isCrossTeam: boolean;
}

export interface Milestone {
  id: string;
  title: string;
  deadline: string;
  completed: boolean;
}

export interface DailyReport {
  id: string;
  employeeId: string;
  date: string;
  workedOn: string;
  taskIds: string[];
  accomplishments: string;
  pending: string;
  tomorrowPlan: string;
  hasBlocker: boolean;
  blockerDescription?: string;
  hoursSpent: number;
  evidences: Evidence[];
  additionalComments?: string;
  status: ReviewStatus;
  feedback?: string;
  reviewedBy?: string;
  submittedAt: string;
  isDraft: boolean;
  /** Set when the author sends a report back after changes were requested. */
  resubmittedAt?: string;
  resubmitCount?: number;
}

/** A request raised from a task: access, information, a blocker, anything someone needs. */
export type TicketKind = 'access' | 'information' | 'blocker' | 'other';
export type TicketStatus = 'open' | 'resolved';

export interface Ticket {
  id: string;
  taskId?: string;
  projectId?: string;
  raisedBy: string;
  title: string;
  details: string;
  kind: TicketKind;
  status: TicketStatus;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  createdAt: string;
}

export interface Evidence {
  id: string;
  type: 'screenshot' | 'document' | 'link' | 'github' | 'figma' | 'gdrive' | 'video' | 'other';
  name: string;
  url: string;
  description?: string;
  previewUrl?: string;
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  type: string;
  size?: number;
}

export interface Comment {
  id: string;
  authorId: string;
  content: string;
  createdAt: string;
  mentions?: string[];
}

export interface Notification {
  id: string;
  userId: string;
  type:
    | 'task_assigned'
    | 'deadline_approaching'
    | 'deadline_changed'
    | 'task_completed'
    | 'report_submitted'
    | 'work_approved'
    | 'changes_requested'
    | 'new_comment'
    | 'mention'
    | 'task_update'
    | 'added_to_project';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  relatedId?: string;
  relatedType?: 'task' | 'project' | 'report' | 'ticket';
}

export interface ActivityEvent {
  id: string;
  type: 'task_update' | 'submission' | 'deadline' | 'collaboration' | 'general';
  actorId: string;
  description: string;
  createdAt: string;
  relatedId?: string;
}
