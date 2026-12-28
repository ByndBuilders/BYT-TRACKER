import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Calendar, Clock, User, FolderKanban, MessageSquare,
  Paperclip, Link2, Send, History, ShieldOff, Lock, CheckCircle2, FileText,
  Plus, LifeBuoy, CornerDownRight, ListTodo
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleTasks, canEditTask, canUpdateTaskStatus } from '../utils/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { PriorityBadge, StatusBadge, OverdueBadge } from '../components/tasks/TaskBits';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { statusConfig } from '../utils/helpers';
import { cn, formatDate, daysUntil, timeAgo, generateId, formatEstimate } from '../utils/helpers';
import type { TaskStatus, TaskPriority, TicketKind } from '../types';

const TaskDetailPage: React.FC = () => {
  const { taskId } = useParams<{ taskId: string }>();
  const { currentUser } = useAuth();
  const { tasks, users, projects, reports, tickets, updateTask, addTaskComment, raiseTicket, updateTicket } = useApp();
  const navigate = useNavigate();

  const [comment, setComment] = useState('');
  const [newLink, setNewLink] = useState('');
  const [commentError, setCommentError] = useState('');

  if (!currentUser) return null;

  const task = tasks.find(t => t.id === taskId);
  const allowed = task ? visibleTasks(currentUser, tasks).some(t => t.id === task.id) : false;

  if (!task || !allowed) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <ShieldOff size={40} className="text-slate-300 mb-4" />
        <h1 className="text-xl font-bold text-slate-900">Task not available</h1>
        <p className="text-sm text-slate-500 mt-2">This task doesn't exist or is outside your permissions.</p>
        <button onClick={() => navigate('/tasks')} className="mt-6 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">Back to tasks</button>
      </div>
    );
  }

  const creator = users.find(u => u.id === task.creatorId);
  const assignees = task.assigneeIds.map(id => users.find(u => u.id === id)).filter(Boolean);
  // Who can be put on this task: the project's people when it belongs to a project,
  // otherwise the task's own department.
  const assignablePeople: any[] = task.projectId
    ? ((projects.find(p => p.id === task.projectId)?.memberIds || []).map(id => users.find(u => u.id === id)).filter(Boolean) as any[])
    : users.filter(u => u.department === task.department && u.active);

  const toggleAssignee = (id: string) => {
    const next = task.assigneeIds.includes(id)
      ? task.assigneeIds.filter(x => x !== id)
      : [...task.assigneeIds, id];
    updateTask(task.id, { assigneeIds: next });
  };
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqKind, setReqKind] = useState<TicketKind>('access');
  const [reqTitle, setReqTitle] = useState('');
  const [reqDetails, setReqDetails] = useState('');
  const [reqError, setReqError] = useState('');
  const [reqSaving, setReqSaving] = useState(false);

  const taskTickets = tickets.filter(t => t.taskId === task.id)
    .slice()
    .sort((a, b) => (a.status === b.status ? +new Date(b.createdAt) - +new Date(a.createdAt) : a.status === 'open' ? -1 : 1));

  const sendRequest = async () => {
    if (!reqTitle.trim()) { setReqError('Say what you need in a line.'); return; }
    setReqSaving(true);
    setReqError('');
    try {
      const made = await raiseTicket({ taskId: task.id, title: reqTitle.trim(), details: reqDetails.trim(), kind: reqKind });
      if (!made) throw new Error('The request could not be raised.');
      setRequestOpen(false);
      setReqTitle(''); setReqDetails(''); setReqKind('access');
    } catch (err: any) {
      setReqError(err?.message || 'The request could not be raised.');
    } finally {
      setReqSaving(false);
    }
  };

  const project = projects.find(p => p.id === task.projectId);
  const parentTask = task.parentTaskId ? tasks.find(t => t.id === task.parentTaskId) : undefined;
  const subTasks = tasks.filter(t => t.parentTaskId === task.id);
  const relatedReports = reports.filter(r => r.taskIds.includes(task.id) && !r.isDraft);
  const editable = canEditTask(currentUser, task);
  const canUpdateStatus = canUpdateTaskStatus(currentUser, task);
  const late = task.status !== 'completed' && daysUntil(task.deadline) < 0;

  const changeStatus = (status: TaskStatus) => {
    updateTask(task.id, { status });
  };

  const changePriority = (priority: TaskPriority) => {
    updateTask(task.id, { priority });
  };

  const changeDeadline = (deadline: string) => {
    updateTask(task.id, { deadline });
  };

  const submitComment = async () => {
    if (!comment.trim()) { setCommentError('Comment cannot be empty.'); return; }
    const content = comment.trim();
    setComment('');
    setCommentError('');
    await addTaskComment(task.id, content);
  };

  const addReferenceLink = () => {
    if (!newLink.trim()) return;
    updateTask(task.id, { referenceLinks: [...task.referenceLinks, newLink.trim()] });
    setNewLink('');
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
        <ArrowLeft size={15} /> Back
      </button>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <StatusBadge status={task.status} />
        {task.status === 'in_review' && currentUser?.role !== 'ceo' && (
          <span className="text-xs text-amber-600">Waiting for a cofounder to close this</span>
        )}
            <PriorityBadge priority={task.priority} />
            {late && <OverdueBadge />}
            <span className="text-xs text-slate-400">Created {timeAgo(task.createdAt)}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{task.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{task.department} · {task.category} · created by {creator?.name}</p>
          {parentTask && (
            <button onClick={() => navigate(`/tasks/${parentTask.id}`)} className="mt-1.5 flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 hover:underline">
              <CornerDownRight size={12} /> Part of: {parentTask.title}
            </button>
          )}
        </div>

        {/* Status changer */}
        {canUpdateStatus && (
          <div className="flex items-center gap-2">
            {task.status !== 'completed' ? (
              <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-2">
                  {/* A cofounder's accept is what closes a task, so it gets its own button. */}
                  {task.status === 'in_review' && currentUser?.role === 'ceo' && (
                    <Button size="sm" icon={<CheckCircle2 size={15} />} onClick={() => changeStatus('completed')}>
                      Accept and complete
                    </Button>
                  )}
                  <select
                    value={task.status}
                    onChange={e => changeStatus(e.target.value as TaskStatus)}
                    className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white font-medium"
                  >
                    {Object.entries(statusConfig).map(([k, v]) => (
                      <option key={k} value={k}>
                        {k === 'completed' && currentUser?.role !== 'ceo' ? 'Completed (sends for review)' : v.label}
                      </option>
                    ))}
                  </select>
                </div>
                {currentUser?.role !== 'ceo' && (
                  <span className="text-xs text-slate-400">A cofounder closes the task.</span>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-end gap-1">
                <span className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 rounded-lg text-sm font-medium"><CheckCircle2 size={15} /> Completed</span>
                {/* A closed task is not a dead end: work found later goes back through review. */}
                {currentUser?.role === 'ceo' ? (
                  <button
                    onClick={() => changeStatus('in_progress')}
                    className="text-xs text-slate-500 hover:text-indigo-700 hover:underline font-medium"
                  >
                    Reopen this task
                  </button>
                ) : (
                  <button
                    onClick={() => changeStatus('completed')}
                    className="text-xs text-slate-500 hover:text-indigo-700 hover:underline font-medium"
                  >
                    Submit for review again
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {/* Description */}
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900">Description</h2></CardHeader>
            <div className="px-5 py-4">
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{task.description}</p>
              {task.instructions && (
                <div className="mt-4 border-l-2 border-indigo-200 pl-3">
                  <p className="text-xs font-semibold text-indigo-600 uppercase tracking-wide mb-1">Additional instructions</p>
                  <p className="text-sm text-slate-600">{task.instructions}</p>
                </div>
              )}
            </div>
          </Card>

          {/* Comments */}
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><MessageSquare size={16} /> Comments ({task.comments.length})</h2></CardHeader>
            <div className="px-5 py-4 space-y-4">
              {task.comments.length === 0 && <p className="text-sm text-slate-400">No comments yet.</p>}
              {task.comments.map(c => {
                const author = users.find(u => u.id === c.authorId);
                return (
                  <div key={c.id} className="flex gap-3">
                    <Avatar initials={author?.avatar || '?'} size="sm" name={author?.name} />
                    <div className="bg-slate-50 rounded-xl px-3.5 py-2.5 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800">{author?.name}</p>
                        <span className="text-xs text-slate-400">{timeAgo(c.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-700 mt-0.5">{c.content}</p>
                    </div>
                  </div>
                );
              })}
              <div className="flex gap-3 pt-2">
                <Avatar initials={currentUser.avatar} size="sm" />
                <div className="flex-1">
                  <textarea
                    value={comment}
                    onChange={e => setComment(e.target.value)}
                    placeholder="Add a comment... mention teammates by first name to notify them."
                    rows={2}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                  />
                  {commentError && <p className="text-xs text-red-600 mt-1">{commentError}</p>}
                  <div className="flex justify-end mt-2">
                    <button onClick={submitComment} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors">
                      <Send size={13} /> Comment
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* Attachments / references */}
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Paperclip size={16} /> Reference Links & Attachments</h2></CardHeader>
            <div className="px-5 py-4 space-y-2">
              {task.referenceLinks.length === 0 && task.attachments.length === 0 && (
                <p className="text-sm text-slate-400">No reference links or attachments.</p>
              )}
              {task.referenceLinks.map((link, i) => (
                <a key={i} href={link} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-800 hover:underline">
                  <Link2 size={14} /> {link.replace(/^https?:\/\//, '')}
                </a>
              ))}
              {task.attachments.map(att => (
                <div key={att.id} className="flex items-center gap-2 text-sm text-slate-600">
                  <Paperclip size={14} className="text-slate-400" /> {att.name}
                </div>
              ))}
              <div className="flex gap-2 pt-2">
                <input
                  value={newLink}
                  onChange={e => setNewLink(e.target.value)}
                  placeholder="Add a reference link (https://...)"
                  className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button onClick={addReferenceLink} className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 transition-colors">Add link</button>
              </div>
            </div>
          </Card>

          {/* Pieces of this task */}
          {subTasks.length > 0 && (
            <Card>
              <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><ListTodo size={16} /> Parts of this task</h2></CardHeader>
              <div className="divide-y divide-slate-50">
                {subTasks.map(st => (
                  <div key={st.id} onClick={() => navigate(`/tasks/${st.id}`)} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-slate-50 cursor-pointer transition-colors">
                    <p className="text-sm text-slate-700 truncate">{st.title}</p>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <StatusBadge status={st.status} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Requests raised on this task */}
          <Card>
            <CardHeader className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900 flex items-center gap-2"><LifeBuoy size={16} /> Requests</h2>
                <p className="text-xs text-slate-400 mt-0.5">Need server access, information or something unblocked? Raise it here. It goes to whoever created the task, the department lead and the cofounders.</p>
              </div>
              <button onClick={() => setRequestOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 transition-colors flex-shrink-0">
                <Plus size={13} /> Raise a request
              </button>
            </CardHeader>
            <div className="divide-y divide-slate-50">
              {taskTickets.length === 0 && <p className="px-5 py-4 text-sm text-slate-400">Nothing raised on this task yet.</p>}
              {taskTickets.map(tk => {
                const raiser = users.find(u => u.id === tk.raisedBy);
                const resolver = users.find(u => u.id === tk.resolvedBy);
                return (
                  <div key={tk.id} className="px-5 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide bg-slate-100 text-slate-600">
                            {tk.kind}
                          </span>
                          <p className="text-sm font-semibold text-slate-800">{tk.title}</p>
                          <span className={cn('px-2 py-0.5 rounded-full text-[11px] font-medium',
                            tk.status === 'open' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
                            {tk.status === 'open' ? 'Open' : 'Resolved'}
                          </span>
                        </div>
                        {tk.details && <p className="text-sm text-slate-600 mt-1 whitespace-pre-line">{tk.details}</p>}
                        <p className="text-xs text-slate-400 mt-1">
                          Raised by {raiser?.name || 'someone'} · {timeAgo(tk.createdAt)}
                          {tk.status === 'resolved' && resolver ? ` · resolved by ${resolver.name}` : ''}
                          {tk.resolutionNote ? ` · ${tk.resolutionNote}` : ''}
                        </p>
                      </div>
                      {tk.status === 'open' && (
                        <button onClick={() => updateTicket(tk.id, { status: 'resolved' })} className="px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-medium hover:bg-emerald-100 transition-colors flex-shrink-0">
                          Mark resolved
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Related daily updates */}
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><FileText size={16} /> Daily Updates referencing this task</h2></CardHeader>
            <div className="px-5 py-4 space-y-3">
              {relatedReports.length === 0 && <p className="text-sm text-slate-400">No daily updates reference this task yet.</p>}
              {relatedReports.map(r => {
                const emp = users.find(u => u.id === r.employeeId);
                return (
                  <div key={r.id} className="border border-slate-200 rounded-xl p-3.5">
                    <div className="flex items-center gap-2 mb-1.5">
                      <Avatar initials={emp?.avatar || '?'} size="xs" />
                      <p className="text-sm font-semibold text-slate-800">{emp?.name}</p>
                      <span className="text-xs text-slate-400">{formatDate(r.date)}</span>
                    </div>
                    <p className="text-sm text-slate-600">{r.accomplishments}</p>
                    <p className="text-xs text-slate-400 mt-1">{r.evidences.length} evidence items · {r.hoursSpent}h</p>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Metadata */}
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900">Details</h2></CardHeader>
            <div className="px-5 py-4 space-y-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1.5"><User size={14} /> Assignees</span>
                <div className="flex flex-wrap gap-1.5 justify-end">
                  {assignees.length === 0 && <span className="text-xs font-medium text-amber-600">Unassigned</span>}
                  {assignees.map(u => (
                    <span key={u!.id} className="flex items-center gap-1.5">
                      <Avatar initials={u!.avatar} size="xs" name={u!.name} />
                      <span className="text-xs text-slate-600">{u!.name.split(' ')[0]}</span>
                    </span>
                  ))}
                </div>
              </div>
              {editable && (
                <div>
                  <p className="text-xs text-slate-400 mb-1.5">Click a name to put them on this task, click again to take them off.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {assignablePeople.length === 0 && <span className="text-xs text-slate-400">Nobody to assign here yet.</span>}
                    {assignablePeople.map(u => {
                      const on = task.assigneeIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => toggleAssignee(u.id)}
                          className={cn('px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                            on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300')}
                        >
                          {u.name.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5"><Calendar size={14} /> Start date</span>
                <span className="text-slate-700 font-medium">{formatDate(task.startDate)}</span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5"><Calendar size={14} /> Deadline</span>
                {editable ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={task.deadline}
                      onChange={e => changeDeadline(e.target.value)}
                      className="border border-slate-200 rounded-lg px-2 py-1 text-xs"
                    />
                  </div>
                ) : (
                  <span className={cn('font-medium flex items-center gap-1.5', late && 'text-red-600')}>
                    {formatDate(task.deadline)}
                    <span title="Only the CEO or your manager can change deadlines"><Lock size={11} className="text-slate-300" /></span>
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5"><Clock size={14} /> Estimated time</span>
                <span className="text-slate-700 font-medium">{formatEstimate(task.estimatedHours)}</span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">Priority</span>
                {editable && currentUser?.role === 'ceo' ? (
                  <select value={task.priority} onChange={e => changePriority(e.target.value as TaskPriority)} className="border border-slate-200 rounded-lg px-2 py-1 text-xs">
                    <option value="low">Low</option><option value="medium">Medium</option>
                    <option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                ) : (
                  <PriorityBadge priority={task.priority} />
                )}
              </div>

              {project && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5"><FolderKanban size={14} /> Project</span>
                  <Link to={`/projects/${project.id}`} className="text-indigo-600 font-medium hover:underline">{project.title}</Link>
                </div>
              )}
            </div>
          </Card>

          {/* Activity history */}
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><History size={16} /> Activity</h2></CardHeader>
            <div className="px-5 py-4 space-y-3">
              <div className="flex gap-2 text-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-1.5 flex-shrink-0" />
                <div>
                  <p className="text-slate-700">Task created by {creator?.name}</p>
                  <p className="text-xs text-slate-400">{timeAgo(task.createdAt)}</p>
                </div>
              </div>
              <div className="flex gap-2 text-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-1.5 flex-shrink-0" />
                <div>
                  <p className="text-slate-700">Last updated</p>
                  <p className="text-xs text-slate-400">{timeAgo(task.updatedAt)}</p>
                </div>
              </div>
              {task.comments.map(c => (
                <div key={c.id} className="flex gap-2 text-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-300 mt-1.5 flex-shrink-0" />
                  <div>
                    <p className="text-slate-700">{users.find(u => u.id === c.authorId)?.name} commented</p>
                    <p className="text-xs text-slate-400">{timeAgo(c.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {!editable && (
            <div className="text-xs text-slate-400 bg-slate-50 border border-slate-100 rounded-xl px-4 py-3 flex items-start gap-2">
              <Lock size={13} className="mt-0.5 flex-shrink-0" />
              Deadlines, priorities and assignments are managed by the CEO or your team lead. You can update the task status and submit progress via daily reports.
            </div>
          )}
        </div>
      </div>
      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title="Raise a request" size="md"
        footer={<><Button variant="secondary" onClick={() => setRequestOpen(false)}>Cancel</Button><Button onClick={sendRequest} loading={reqSaving}>Raise it</Button></>}>
        <div className="space-y-4">
          <p className="text-sm text-slate-500">On <span className="font-medium text-slate-700">{task.title}</span>. This is for something you need from someone else, not work of your own.</p>
          <div>
            <label className="text-sm font-medium text-slate-700">What kind of request?</label>
            <div className="flex flex-wrap gap-2 mt-1.5">
              {([['access', 'Access'], ['information', 'Information'], ['blocker', 'Blocker'], ['other', 'Other']] as const).map(([value, label]) => (
                <button key={value} type="button" onClick={() => setReqKind(value)}
                  className={cn('px-3 py-1.5 rounded-full text-sm font-medium border transition-colors',
                    reqKind === value ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300')}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">What do you need? *</label>
            <input value={reqTitle} onChange={e => { setReqTitle(e.target.value); setReqError(''); }}
              placeholder="e.g., Server access for the Sumrun website"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Anything else they should know?</label>
            <textarea value={reqDetails} onChange={e => setReqDetails(e.target.value)} rows={3}
              placeholder="Which server, what for, and by when."
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
          </div>
          {reqError && <p className="text-xs text-red-600">{reqError}</p>}
        </div>
      </Modal>
    </div>
  );
};

export default TaskDetailPage;
