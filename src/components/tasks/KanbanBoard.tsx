import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Clock, FolderKanban } from 'lucide-react';
import { cn, priorityConfig, statusConfig, daysUntil } from '../../utils/helpers';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../ui/Avatar';
import type { Task, TaskStatus } from '../../types';
const columns: { id: TaskStatus; label: string; accent: string }[] = [
  { id: 'backlog', label: 'Backlog', accent: 'bg-slate-400' },
  { id: 'todo', label: 'To Do', accent: 'bg-sky-400' },
  { id: 'in_progress', label: 'In Progress', accent: 'bg-indigo-500' },
  { id: 'in_review', label: 'In Review', accent: 'bg-violet-500' },
  { id: 'completed', label: 'Completed', accent: 'bg-emerald-500' },
];

interface KanbanBoardProps {
  tasks: Task[];
  allowDrag?: boolean;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({ tasks, allowDrag = true }) => {
  const navigate = useNavigate();
  const { updateTask, users } = useApp();
  const { currentUser } = useAuth();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  const usersLookup = (id: string) => users.find(u => u.id === id);

  const moveTask = (taskId: string, newStatus: TaskStatus) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task || task.status === newStatus) return;
    // optimistic local flip; server snapshot confirms/authoritative-updates it
    updateTask(taskId, { status: newStatus });
  };

  const canDrag = (task: Task): boolean => {
    if (!currentUser || !allowDrag) return false;
    if (currentUser.role === 'ceo') return true;
    if (currentUser.role === 'team_lead' && task.department === currentUser.department) return true;
    return task.assigneeIds.includes(currentUser.id);
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {columns.map(col => {
        const colTasks = tasks.filter(t => t.status === col.id);
        return (
          <div
            key={col.id}
            className={cn(
              'flex-shrink-0 w-72 bg-slate-50 rounded-xl border border-slate-200 flex flex-col',
              dragOverCol === col.id && 'border-indigo-300 bg-indigo-50/50'
            )}
            onDragOver={e => { e.preventDefault(); setDragOverCol(col.id); }}
            onDragLeave={() => setDragOverCol(c => (c === col.id ? null : c))}
            onDrop={e => {
              e.preventDefault();
              setDragOverCol(null);
              if (draggedId) moveTask(draggedId, col.id);
              setDraggedId(null);
            }}
          >
            <div className="flex items-center gap-2 px-3.5 py-3">
              <span className={cn('w-2 h-2 rounded-full', col.accent)} />
              <span className="text-sm font-semibold text-slate-700">{col.label}</span>
              <span className="ml-auto text-xs text-slate-400 font-medium">{colTasks.length}</span>
            </div>
            <div className="flex flex-col gap-2.5 px-2.5 pb-3 min-h-24">
              {colTasks.length === 0 && (
                <div className="text-center text-xs text-slate-400 py-6 border-2 border-dashed border-slate-200 rounded-lg">
                  No tasks
                </div>
              )}
              {colTasks.map(task => {
                const overdue = task.status !== 'completed' && daysUntil(task.deadline) < 0;
                return (
                  <div
                    key={task.id}
                    draggable={canDrag(task)}
                    onDragStart={() => setDraggedId(task.id)}
                    onDragEnd={() => setDraggedId(null)}
                    onClick={() => navigate(`/tasks/${task.id}`)}
                    className={cn(
                      'bg-white rounded-lg border border-slate-200 p-3 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer',
                      draggedId === task.id && 'opacity-40',
                      !canDrag(task) && 'cursor-pointer'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <p className="text-sm font-medium text-slate-900 line-clamp-2 leading-snug">{task.title}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      <span className={cn(
                        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium',
                        priorityConfig[task.priority].bg, priorityConfig[task.priority].color
                      )}>
                        <span className={cn('w-1 h-1 rounded-full', priorityConfig[task.priority].dot)} />
                        {priorityConfig[task.priority].label}
                      </span>
                      {overdue && (
                        <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-red-50 text-red-600">Overdue</span>
                      )}
                    </div>
                    {/* Only a cofounder closes a task, so the accept sits on the card itself. */}
                    {col.id === 'in_review' && currentUser?.role === 'ceo' && (
                      <button
                        onClick={e => { e.stopPropagation(); moveTask(task.id, 'completed'); }}
                        onDragStart={e => e.preventDefault()}
                        title="Accept and complete"
                        className="mb-2 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                      >
                        <Check size={12} /> Accept
                      </button>
                    )}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 text-xs text-slate-400">
                        <Clock size={11} />
                        <span className={overdue ? 'text-red-500 font-medium' : ''}>
                          {daysUntil(task.deadline) === 0 ? 'Today' :
                           daysUntil(task.deadline) === 1 ? 'Tomorrow' :
                           daysUntil(task.deadline) < 0 ? `${Math.abs(daysUntil(task.deadline))}d late` :
                           `${daysUntil(task.deadline)}d left`}
                        </span>
                        {task.projectId && <FolderKanban size={11} className="ml-1.5" />}
                      </div>
                      <div className="flex -space-x-1.5">
                        {task.assigneeIds.slice(0, 3).map(id => {
                          const u = usersLookup(id);
                          return u ? <Avatar key={id} initials={u.avatar} size="xs" name={u.name} className="ring-2 ring-white" /> : null;
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};


