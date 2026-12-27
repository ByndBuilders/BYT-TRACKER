import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LifeBuoy, CheckCircle2, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Tabs } from '../components/ui/Tabs';
import { cn, timeAgo } from '../utils/helpers';

const kindLabel: Record<string, string> = { access: 'Access', information: 'Information', blocker: 'Blocker', other: 'Other' };

const RequestsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { tickets, tasks, users, updateTicket } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState('open');

  const visible = useMemo(() => {
    if (!currentUser) return [];
    const taskById = new Map(tasks.map(t => [t.id, t]));
    return tickets.filter(tk => {
      if (currentUser.role === 'ceo') return true;
      if (tk.raisedBy === currentUser.id) return true;
      const task = tk.taskId ? taskById.get(tk.taskId) : undefined;
      if (!task) return false;
      if (task.assigneeIds.includes(currentUser.id)) return true;
      if (task.creatorId === currentUser.id) return true;
      return currentUser.role === 'team_lead' && task.department === currentUser.department;
    });
  }, [tickets, tasks, currentUser]);

  const shown = (tab === 'open' ? visible.filter(t => t.status === 'open') : visible)
    .slice()
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const openCount = visible.filter(t => t.status === 'open').length;

  const canClose = (ticket: { raisedBy: string; taskId?: string }) => {
    if (!currentUser) return false;
    if (currentUser.role === 'ceo' || ticket.raisedBy === currentUser.id) return true;
    const task = ticket.taskId ? tasks.find(t => t.id === ticket.taskId) : undefined;
    if (!task) return false;
    return task.creatorId === currentUser.id || (currentUser.role === 'team_lead' && task.department === currentUser.department);
  };

  if (!currentUser) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Requests</h1>
        <p className="text-sm text-slate-500 mt-1">
          Everything the team has asked for — access, information, something unblocked — raised from the task it is holding up.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Open</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{openCount}</p>
        </div></Card>
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Resolved</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{visible.length - openCount}</p>
        </div></Card>
        <Card><div className="p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wide">Raised by you</p>
          <p className="text-2xl font-bold text-slate-800 mt-1">{visible.filter(t => t.raisedBy === currentUser.id).length}</p>
        </div></Card>
      </div>

      <Tabs tabs={[{ id: 'open', label: 'Open', count: openCount }, { id: 'all', label: 'All', count: visible.length }]} activeTab={tab} onChange={setTab} />

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><LifeBuoy size={16} /> {tab === 'open' ? 'Open requests' : 'All requests'}</h2>
          <span className="text-xs text-slate-400">{shown.length} shown</span>
        </CardHeader>
        <div className="divide-y divide-slate-50">
          {shown.length === 0 && (
            <EmptyState title={tab === 'open' ? 'Nothing open' : 'No requests yet'} description="Open a task and use Raise a request when you need access or information from someone." />
          )}
          {shown.map(tk => {
            const raiser = users.find(u => u.id === tk.raisedBy);
            const task = tk.taskId ? tasks.find(t => t.id === tk.taskId) : undefined;
            const resolver = users.find(u => u.id === tk.resolvedBy);
            return (
              <div key={tk.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide bg-slate-100 text-slate-600">{kindLabel[tk.kind] || tk.kind}</span>
                      <p className="text-sm font-semibold text-slate-800">{tk.title}</p>
                      <span className={cn('px-2 py-0.5 rounded-full text-[11px] font-medium',
                        tk.status === 'open' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
                        {tk.status === 'open' ? 'Open' : 'Resolved'}
                      </span>
                    </div>
                    {tk.details && <p className="text-sm text-slate-600 mt-1 whitespace-pre-line">{tk.details}</p>}
                    <div className="flex items-center gap-2 mt-1.5 text-xs text-slate-400 flex-wrap">
                      <span>Raised by {raiser?.name || 'someone'}</span>
                      <span>· {timeAgo(tk.createdAt)}</span>
                      {task && (
                        <button onClick={() => navigate(`/tasks/${task.id}`)} className="flex items-center gap-1 text-indigo-600 hover:text-indigo-800 hover:underline">
                          {task.title.length > 40 ? task.title.slice(0, 40) + '…' : task.title} <ExternalLink size={11} />
                        </button>
                      )}
                      {tk.status === 'resolved' && resolver && <span>· resolved by {resolver.name}</span>}
                      {tk.resolutionNote && <span>· {tk.resolutionNote}</span>}
                    </div>
                  </div>
                  {tk.status === 'open' && canClose(tk) && (
                    <button onClick={() => updateTicket(tk.id, { status: 'resolved' })}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-medium hover:bg-emerald-100 transition-colors flex-shrink-0">
                      <CheckCircle2 size={12} /> Mark resolved
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};

export default RequestsPage;
