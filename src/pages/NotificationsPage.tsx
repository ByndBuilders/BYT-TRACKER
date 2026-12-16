import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { cn, timeAgo } from '../utils/helpers';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'tasks', label: 'Tasks', types: ['task_assigned', 'task_completed', 'deadline_approaching', 'deadline_changed'] },
  { id: 'reports', label: 'Work reports', types: ['report_submitted', 'work_approved', 'changes_requested'] },
  { id: 'comments', label: 'Comments & mentions', types: ['new_comment', 'mention'] },
  { id: 'projects', label: 'Projects', types: ['added_to_project'] },
];

const iconColor: Record<string, string> = {
  task_assigned: 'bg-indigo-50 text-indigo-600',
  deadline_approaching: 'bg-amber-50 text-amber-600',
  deadline_changed: 'bg-amber-50 text-amber-600',
  task_completed: 'bg-emerald-50 text-emerald-600',
  report_submitted: 'bg-sky-50 text-sky-600',
  work_approved: 'bg-emerald-50 text-emerald-600',
  changes_requested: 'bg-red-50 text-red-600',
  new_comment: 'bg-slate-100 text-slate-600',
  mention: 'bg-violet-50 text-violet-600',
  added_to_project: 'bg-violet-50 text-violet-600',
};

const NotificationsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { notifications, markNotificationRead, markAllNotificationsRead } = useApp();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');

  if (!currentUser) return null;

  const mine = notifications
    .filter(n => n.userId === currentUser.id)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const filtered = filter === 'all'
    ? mine
    : mine.filter(n => FILTERS.find(f => f.id === filter)?.types?.includes(n.type));

  const unread = mine.filter(n => !n.read).length;

  const openRelated = (n: typeof mine[number]) => {
    markNotificationRead(n.id);
    if (n.relatedType === 'task') navigate(`/tasks/${n.relatedId}`);
    else if (n.relatedType === 'project') navigate(`/projects/${n.relatedId}`);
    else if (n.relatedType === 'report') navigate(currentUser.role === 'employee' ? '/submissions' : '/reviews');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-500 mt-1">{unread} unread of {mine.length} total.</p>
        </div>
        {unread > 0 && (
          <button onClick={() => markAllNotificationsRead(currentUser.id)} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors">
            <CheckCheck size={15} /> Mark all as read
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cn('px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
              filter === f.id ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300')}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Bell size={16} /> Inbox</h2></CardHeader>
        <div className="divide-y divide-slate-50">
          {filtered.length === 0 && (
            <EmptyState title="Nothing here" description="Notifications matching this filter will appear as work happens." />
          )}
          {filtered.map(n => (
            <div
              key={n.id}
              onClick={() => openRelated(n)}
              className={cn('flex items-start gap-3 px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors', !n.read && 'bg-indigo-50/30')}
            >
              <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold', iconColor[n.type] || 'bg-slate-100 text-slate-600')}>
                {n.title.slice(0, 1)}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                <p className="text-xs text-slate-400 mt-1">{timeAgo(n.createdAt)}</p>
              </div>
              {!n.read && <span className="w-2 h-2 bg-indigo-500 rounded-full mt-2 flex-shrink-0" />}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

export default NotificationsPage;
