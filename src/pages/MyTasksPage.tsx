import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckSquare, LayoutGrid, List } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Avatar } from '../components/ui/Avatar';
import { KanbanBoard } from '../components/tasks/KanbanBoard';
import { PriorityBadge, StatusBadge, OverdueBadge } from '../components/tasks/TaskBits';
import DailyReportModal from '../components/reports/DailyReportModal';
import { cn, formatDate, daysUntil } from '../utils/helpers';
import { Send } from 'lucide-react';

const MyTasksPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { tasks, projects } = useApp();
  const navigate = useNavigate();
  const [view, setView] = useState<'list' | 'kanban'>('list');
  const [reportOpen, setReportOpen] = useState(false);

  const myTasks = useMemo(
    () => tasks.filter(t => t.assigneeIds.includes(currentUser?.id || '')),
    [tasks, currentUser]
  );

  if (!currentUser) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Tasks</h1>
          <p className="text-sm text-slate-500 mt-1">Work assigned to you across all projects.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setView('list')} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-all', view === 'list' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200')}>
            <List size={14} /> List
          </button>
          <button onClick={() => setView('kanban')} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-all', view === 'kanban' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200')}>
            <LayoutGrid size={14} /> Kanban
          </button>
          <button onClick={() => setReportOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <Send size={15} /> Submit Today's Work
          </button>
        </div>
      </div>

      {view === 'kanban' ? (
        <KanbanBoard tasks={myTasks} />
      ) : (
        <Card>
          {myTasks.length === 0 ? (
            <EmptyState icon={<CheckSquare size={40} />} title="No tasks assigned to you" description="When your manager or the CEO assigns you work, it will show up here." />
          ) : (
            <div className="divide-y divide-slate-50">
              {myTasks.map(t => {
                const late = t.status !== 'completed' && daysUntil(t.deadline) < 0;
                return (
                  <div key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 cursor-pointer transition-colors">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{t.title}</p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="text-xs text-slate-400">{t.department}</span>
                        {t.projectId && <span className="text-xs text-indigo-500">· {projects.find(p => p.id === t.projectId)?.title}</span>}
                      </div>
                    </div>
                    <PriorityBadge priority={t.priority} />
                    <StatusBadge status={t.status} />
                    <div className="text-right w-28">
                      <p className={cn('text-xs', late ? 'text-red-600 font-semibold' : 'text-slate-500')}>{formatDate(t.deadline)}</p>
                      {late && <OverdueBadge />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <DailyReportModal open={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
};

export default MyTasksPage;
