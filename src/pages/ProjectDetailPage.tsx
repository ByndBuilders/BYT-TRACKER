import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Share2, Users, Calendar, CheckCircle2, Circle, MessageSquare,
  Send, ShieldOff, Flag, Activity, ListTodo
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleProjects } from '../utils/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { Tabs } from '../components/ui/Tabs';
import { StatusBadge, PriorityBadge } from '../components/tasks/TaskBits';
import { formatDate, timeAgo, cn, daysUntil } from '../utils/helpers';

const ProjectDetailPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const { currentUser } = useAuth();
  const { projects, tasks, users, reports, updateProject, addProjectDiscussion, activityFeed } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview');
  const [message, setMessage] = useState('');

  if (!currentUser) return null;

  const project = projects.find(p => p.id === projectId);
  const allowed = project ? visibleProjects(currentUser, projects).some(p => p.id === project.id) : false;

  if (!project || !allowed) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <ShieldOff size={40} className="text-slate-300 mb-4" />
        <h1 className="text-xl font-bold text-slate-900">Project not available</h1>
        <p className="text-sm text-slate-500 mt-2">You don't have access to this project.</p>
        <button onClick={() => navigate('/projects')} className="mt-6 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">Back to projects</button>
      </div>
    );
  }

  const owner = users.find(u => u.id === project.ownerId);
  const pTasks = tasks.filter(t => t.projectId === project.id);
  const done = pTasks.filter(t => t.status === 'completed').length;
  const progress = pTasks.length ? Math.round((done / pTasks.length) * 100) : 0;
  const milestonesDone = project.milestones.filter(m => m.completed).length;

  // Privacy: non-CEO viewers see project tasks relevant to their department or assigned to them
  const visibleProjectTasks = currentUser.role === 'ceo'
    ? pTasks
    : pTasks.filter(t => t.department === currentUser.department || t.assigneeIds.includes(currentUser.id));

  // Activity related to project
  const projectActivity = activityFeed.filter(a => a.relatedId === project.id);

  const members = project.memberIds.map(id => users.find(u => u.id === id)).filter(Boolean);

  const postDiscussion = async () => {
    if (!message.trim()) return;
    const content = message.trim();
    setMessage('');
    await addProjectDiscussion(project.id, content);
  };

  const toggleMilestone = (milestoneId: string) => {
    if (currentUser.role !== 'ceo' && currentUser.id !== project.ownerId) return;
    updateProject(project.id, {
      milestones: project.milestones.map(m => m.id === milestoneId ? { ...m, completed: !m.completed } : m),
    });
  };

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'tasks', label: 'Tasks', count: visibleProjectTasks.length },
    { id: 'discussion', label: 'Discussion', count: project.discussions.length },
    { id: 'members', label: 'Members', count: members.length },
    { id: 'activity', label: 'Activity' },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      <button onClick={() => navigate('/projects')} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
        <ArrowLeft size={15} /> Back to projects
      </button>

      {/* Header */}
      <div>
        <div className="flex items-center gap-2 flex-wrap mb-2">
          {project.isCrossTeam && (
            <span className="flex items-center gap-1 px-2.5 py-0.5 bg-violet-50 text-violet-600 rounded-full text-xs font-semibold">
              <Share2 size={12} /> Cross-Team Project
            </span>
          )}
          <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-semibold', project.status === 'active' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500')}>
            {project.status.replace('_', ' ')}
          </span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">{project.title}</h1>
        <p className="text-sm text-slate-500 mt-1">{project.description}</p>
      </div>

      {/* Meta cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Owner</p>
          <div className="flex items-center gap-2 mt-1.5">
            <Avatar initials={owner?.avatar || '?'} size="sm" />
            <p className="text-sm font-semibold text-slate-800">{owner?.name}</p>
          </div>
        </div></Card>
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Deadline</p>
          <p className="text-sm font-semibold text-slate-800 mt-1.5 flex items-center gap-1.5"><Calendar size={14} /> {formatDate(project.deadline)}</p>
        </div></Card>
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Milestones</p>
          <p className="text-sm font-semibold text-slate-800 mt-1.5">{milestonesDone}/{project.milestones.length} complete</p>
        </div></Card>
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Progress</p>
          <div className="mt-2">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">{done}/{pTasks.length} tasks</span>
              <span className="font-semibold text-slate-700">{progress}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div></Card>
      </div>

      {/* Participating departments */}
      <Card>
        <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Users size={16} /> Participating Departments</h2></CardHeader>
        <div className="px-5 py-4 flex flex-wrap gap-2">
          {project.departmentIds.map(d => (
            <span key={d} className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-full text-sm font-medium">{d}</span>
          ))}
        </div>
      </Card>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      {/* Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Flag size={16} /> Milestones</h2></CardHeader>
            <div className="px-5 py-4 space-y-3">
              {project.milestones.length === 0 && <p className="text-sm text-slate-400">No milestones defined.</p>}
              {project.milestones.map(m => (
                <div key={m.id} className="flex items-center gap-3">
                  <button
                    onClick={() => toggleMilestone(m.id)}
                    className={cn('transition-colors', m.completed ? 'text-emerald-500' : 'text-slate-300 hover:text-indigo-400')}
                  >
                    {m.completed ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                  </button>
                  <div className="flex-1">
                    <p className={cn('text-sm', m.completed ? 'text-slate-400 line-through' : 'text-slate-800 font-medium')}>{m.title}</p>
                    <p className={cn('text-xs', daysUntil(m.deadline) < 0 && !m.completed ? 'text-red-500' : 'text-slate-400')}>
                      Due {formatDate(m.deadline)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><ListTodo size={16} /> Shared Tasks</h2></CardHeader>
            <div className="divide-y divide-slate-50">
              {visibleProjectTasks.length === 0 && <p className="text-sm text-slate-400 px-5 py-4">No tasks visible to you in this project.</p>}
              {visibleProjectTasks.map(t => (
                <div key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                    <p className="text-xs text-slate-400">{t.department} team</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <PriorityBadge priority={t.priority} />
                    <StatusBadge status={t.status} />
                  </div>
                </div>
              ))}
            </div>
            {currentUser.role !== 'ceo' && visibleProjectTasks.length > 0 && (
              <p className="px-5 pb-4 text-xs text-slate-400">
                You only see tasks assigned to you or owned by your department within this shared project.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* Tasks tab */}
      {tab === 'tasks' && (
        <Card>
          <div className="divide-y divide-slate-50">
            {visibleProjectTasks.length === 0 && <p className="text-sm text-slate-400 px-5 py-8 text-center">No visible tasks.</p>}
            {visibleProjectTasks.map(t => (
              <div key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                  <p className="text-xs text-slate-400">{t.department} · due {formatDate(t.deadline)}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <PriorityBadge priority={t.priority} />
                  <StatusBadge status={t.status} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Discussion */}
      {tab === 'discussion' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><MessageSquare size={16} /> Project Discussion</h2></CardHeader>
          <div className="px-5 py-4 space-y-4">
            <p className="text-xs text-slate-400">Mention collaborators by their first name (e.g. "Priya") to notify them.</p>
            {project.discussions.length === 0 && <p className="text-sm text-slate-400">No discussion yet. Start the conversation!</p>}
            {project.discussions.map(d => {
              const author = users.find(u => u.id === d.authorId);
              return (
                <div key={d.id} className="flex gap-3">
                  <Avatar initials={author?.avatar || '?'} size="sm" name={author?.name} />
                  <div className="bg-slate-50 rounded-xl px-3.5 py-2.5 flex-1">
                    <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800">{author?.name}</p>
                      <span className="text-xs text-slate-400">{author?.department}</span>
                      <span className="text-xs text-slate-400 ml-auto">{timeAgo(d.createdAt)}</span>
                    </div>
                    <p className="text-sm text-slate-700 mt-0.5">{d.content}</p>
                  </div>
                </div>
              );
            })}
            <div className="flex gap-3 pt-2">
              <Avatar initials={currentUser.avatar} size="sm" />
              <div className="flex-1">
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  rows={2}
                  placeholder="Share an update with all project collaborators..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
                <div className="flex justify-end mt-2">
                  <button onClick={postDiscussion} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors">
                    <Send size={13} /> Post
                  </button>
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Members */}
      {tab === 'members' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Users size={16} /> Project Members</h2></CardHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-5">
            {members.map(u => (
              <div key={u!.id} onClick={() => navigate(`/employees/${u!.id}`)} className="flex items-center gap-3 border border-slate-200 rounded-xl p-3 hover:border-indigo-300 transition-all cursor-pointer">
                <Avatar initials={u!.avatar} size="lg" name={u!.name} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{u!.name}</p>
                  <p className="text-xs text-slate-500 truncate">{u!.designation}</p>
                  <span className="text-xs text-slate-400">{u!.department}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Activity */}
      {tab === 'activity' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Activity size={16} /> Project Activity</h2></CardHeader>
          <div className="px-5 py-4 space-y-4">
            {projectActivity.length === 0 && <p className="text-sm text-slate-400">No recorded activity for this project yet.</p>}
            {projectActivity.map(a => (
              <div key={a.id} className="flex gap-3">
                <Avatar initials={users.find(u => u.id === a.actorId)?.avatar || '?'} size="xs" />
                <div>
                  <p className="text-sm text-slate-700">{a.description}</p>
                  <p className="text-xs text-slate-400">{timeAgo(a.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

export default ProjectDetailPage;
