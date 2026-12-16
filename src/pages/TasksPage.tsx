import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ListTodo, ArrowUpDown, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleTasks } from '../utils/permissions';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Avatar } from '../components/ui/Avatar';
import { PriorityBadge, StatusBadge, OverdueBadge } from '../components/tasks/TaskBits';
import TaskCreateModal from '../components/tasks/TaskCreateModal';
import { cn, formatDate, daysUntil } from '../utils/helpers';
import type { TaskPriority, TaskStatus } from '../types';

type SortKey = 'title' | 'deadline' | 'priority' | 'status';

const priorityOrder: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const statusOrder: Record<TaskStatus, number> = { in_progress: 0, in_review: 1, todo: 2, backlog: 3, completed: 4 };

const TasksPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { tasks, users, teams } = useApp();
  const navigate = useNavigate();

  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [sortKey, setSortKey] = useState<SortKey>('deadline');
  const [sortAsc, setSortAsc] = useState(true);

  if (!currentUser) return null;

  const scoped = useMemo(() => visibleTasks(currentUser, tasks), [tasks, currentUser]);

  const rows = useMemo(() => {
    let list = scoped.filter(t => {
      if (deptFilter !== 'all' && t.department !== deptFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'title') cmp = a.title.localeCompare(b.title);
      else if (sortKey === 'deadline') cmp = +new Date(a.deadline) - +new Date(b.deadline);
      else if (sortKey === 'priority') cmp = priorityOrder[a.priority] - priorityOrder[b.priority];
      else cmp = statusOrder[a.status] - statusOrder[b.status];
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [scoped, deptFilter, statusFilter, priorityFilter, search, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(v => !v);
    else { setSortKey(key); setSortAsc(true); }
  };

  const departments = currentUser.role === 'ceo'
    ? teams.map(t => t.name)
    : [currentUser.department];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{currentUser.role === 'ceo' ? 'All Tasks' : 'Team Tasks'}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {currentUser.role === 'ceo'
              ? 'Every task across the organization.'
              : `Tasks belonging to the ${currentUser.department} team.`}
          </p>
        </div>
        {(currentUser.role === 'ceo' || currentUser.role === 'team_lead') && (
          <button onClick={() => setCreateOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <Plus size={15} /> Create Task
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52 max-w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        {currentUser.role === 'ceo' && (
          <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
            <option value="all">All departments</option>
            {departments.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        )}
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as any)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
          <option value="all">All statuses</option>
          <option value="backlog">Backlog</option>
          <option value="todo">To Do</option>
          <option value="in_progress">In Progress</option>
          <option value="in_review">In Review</option>
          <option value="completed">Completed</option>
        </select>
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value as any)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
          <option value="all">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <span className="text-xs text-slate-400 ml-auto">{rows.length} task{rows.length === 1 ? '' : 's'}</span>
      </div>

      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<ListTodo size={40} />} title="No tasks found" description="Try adjusting your filters or create a new task." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
                  <th className="px-5 py-3 font-medium cursor-pointer select-none" onClick={() => toggleSort('title')}>
                    <span className="inline-flex items-center gap-1">Task <ArrowUpDown size={11} /></span>
                  </th>
                  <th className="px-3 py-3 font-medium">Assignees</th>
                  <th className="px-3 py-3 font-medium">Department</th>
                  <th className="px-3 py-3 font-medium cursor-pointer select-none" onClick={() => toggleSort('priority')}>
                    <span className="inline-flex items-center gap-1">Priority <ArrowUpDown size={11} /></span>
                  </th>
                  <th className="px-3 py-3 font-medium cursor-pointer select-none" onClick={() => toggleSort('status')}>
                    <span className="inline-flex items-center gap-1">Status <ArrowUpDown size={11} /></span>
                  </th>
                  <th className="px-3 py-3 font-medium cursor-pointer select-none" onClick={() => toggleSort('deadline')}>
                    <span className="inline-flex items-center gap-1">Deadline <ArrowUpDown size={11} /></span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(t => {
                  const late = t.status !== 'completed' && daysUntil(t.deadline) < 0;
                  return (
                    <tr key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-800 max-w-72 truncate">{t.title}</p>
                        <p className="text-xs text-slate-400">{t.category}</p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex -space-x-1.5">
                          {t.assigneeIds.slice(0, 3).map(id => {
                            const u = users.find(x => x.id === id);
                            return u ? <Avatar key={id} initials={u.avatar} size="xs" name={u.name} className="ring-2 ring-white" /> : null;
                          })}
                          {t.assigneeIds.length > 3 && <span className="text-xs text-slate-400 self-center ml-3">+{t.assigneeIds.length - 3}</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{t.department}</td>
                      <td className="px-3 py-3"><PriorityBadge priority={t.priority} /></td>
                      <td className="px-3 py-3"><StatusBadge status={t.status} /></td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className={cn(late ? 'text-red-600 font-medium' : 'text-slate-600')}>{formatDate(t.deadline)}</span>
                          {late && <OverdueBadge />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
};

export default TasksPage;
