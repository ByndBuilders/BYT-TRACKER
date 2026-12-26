import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Users, Activity, CheckCircle2, AlertTriangle, FolderKanban,
  LayoutGrid, List, FileText, Send, ShieldCheck, UploadCloud
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Card, CardHeader } from '../ui/Card';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Tabs } from '../ui/Tabs';
import { StatsCard } from '../ui/StatsCard';
import { KanbanBoard } from '../tasks/KanbanBoard';
import { PriorityBadge, StatusBadge, OverdueBadge, ReviewStatusBadge } from '../tasks/TaskBits';
import { canAccessTeamDashboard, visibleReports } from '../../utils/permissions';
import { cn, formatDate, daysUntil, timeAgo } from '../../utils/helpers';
import TaskCreateModal from '../tasks/TaskCreateModal';
import type { Department, TaskStatus } from '../../types';

const viewTabs = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid size={14} /> },
  { id: 'tasks', label: 'Tasks', icon: <List size={14} /> },
  { id: 'updates', label: 'Daily Updates', icon: <FileText size={14} /> },
  { id: 'projects', label: 'Projects', icon: <FolderKanban size={14} /> },
  { id: 'members', label: 'Members', icon: <Users size={14} /> },
  { id: 'activity', label: 'Activity', icon: <Activity size={14} /> },
];

export const TeamWorkspace: React.FC<{ department: Department; isDashboard?: boolean }> = ({ department, isDashboard = false }) => {
  const { currentUser } = useAuth();
  const { tasks, users, teams, reports, projects, activityFeed } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const isCEO = currentUser?.role === 'ceo';
  const isLeadHere = currentUser?.role === 'team_lead' && currentUser.department === department;

  const team = teams.find(t => t.name === department);
  const deptTasks = useMemo(() => tasks.filter(t => t.department === department), [tasks, department]);
  const deptUsers = useMemo(() => users.filter(u => u.department === department && u.role !== 'ceo'), [users, department]);
  const deptReports = useMemo(
    () => visibleReports({ ...(currentUser as any) }, reports, users)
      .filter(r => {
        const emp = users.find(u => u.id === r.employeeId);
        return emp?.department === department;
      })
      .sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt)),
    [reports, users, department, currentUser]
  );
  const deptProjects = projects.filter(p => p.departmentIds.includes(department));

  const teamActivity = activityFeed
    .filter(a => users.find(u => u.id === a.actorId)?.department === department)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  if (!currentUser || !team) return null;

  const activeTasks = deptTasks.filter(t => t.status === 'in_progress' || t.status === 'in_review');
  const doneTasks = deptTasks.filter(t => t.status === 'completed');
  const overdueTasks = deptTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0);
  const submittedToday = deptReports.filter(r => r.date === new Date().toISOString().split('T')[0]);
  const completion = deptTasks.length ? Math.round((doneTasks.length / deptTasks.length) * 100) : 0;

  const lead = users.find(u => u.id === team.leadId);
  const filteredTasks = statusFilter === 'all' ? deptTasks : deptTasks.filter(t => t.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{department}</h1>
            {isCEO && (
              <span className="flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-full text-xs font-medium">
                <ShieldCheck size={12} /> CEO view
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">{team.description} Team lead: {lead?.name || 'no lead yet'}.</p>
        </div>
        {(isCEO || isLeadHere) && isDashboard && (
          <button onClick={() => setCreateOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <List size={15} /> Create Task
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatsCard title="Members" value={deptUsers.length} icon={<Users size={18} className="text-indigo-600" />} iconBg="bg-indigo-50" />
        <StatsCard title="Active Projects" value={deptProjects.length} icon={<FolderKanban size={18} className="text-violet-600" />} iconBg="bg-violet-50" />
        <StatsCard title="Pending Tasks" value={deptTasks.filter(t => ['backlog', 'todo'].includes(t.status)).length} icon={<List size={18} className="text-sky-600" />} iconBg="bg-sky-50" />
        <StatsCard title="Completed" value={doneTasks.length} icon={<CheckCircle2 size={18} className="text-emerald-600" />} iconBg="bg-emerald-50" />
        <StatsCard title="Overdue" value={overdueTasks.length} icon={<AlertTriangle size={18} className="text-red-600" />} iconBg="bg-red-50" />
        <StatsCard title="Team Progress" value={`${completion}%`} icon={<Activity size={18} className="text-amber-600" />} iconBg="bg-amber-50" />
      </div>

      {/* Tabs */}
      <Tabs
        tabs={viewTabs.map(t => ({ ...t, count: t.id === 'tasks' ? deptTasks.length : t.id === 'members' ? deptUsers.length : t.id === 'updates' ? deptReports.length : t.id === 'projects' ? deptProjects.length : undefined }))}
        activeTab={tab}
        onChange={setTab}
      />

      {/* Tab: Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2">
            <CardHeader>
              <h2 className="font-semibold text-slate-900">Upcoming Deadlines & Recent Submissions</h2>
            </CardHeader>
            <div className="divide-y divide-slate-50">
              {deptTasks
                .filter(t => t.status !== 'completed')
                .sort((a, b) => +new Date(a.deadline) - +new Date(b.deadline))
                .slice(0, 5)
                .map(t => (
                  <div key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                      <p className="text-xs text-slate-400">{t.assigneeIds.map(id => users.find(u => u.id === id)?.name).filter(Boolean).join(', ') || 'Unassigned'}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <PriorityBadge priority={t.priority} />
                      <span className={cn('text-xs', daysUntil(t.deadline) < 0 ? 'text-red-600 font-medium' : 'text-slate-500')}>{formatDate(t.deadline)}</span>
                    </div>
                  </div>
                ))}
              {deptReports.slice(0, 3).map(r => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{users.find(u => u.id === r.employeeId)?.name} — daily report</p>
                    <p className="text-xs text-slate-400 line-clamp-1">{r.accomplishments}</p>
                  </div>
                  <ReviewStatusBadge status={r.status} />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="font-semibold text-slate-900">Team Activity</h2>
            </CardHeader>
            <div className="p-5 space-y-4 max-h-96 overflow-y-auto">
              {teamActivity.length === 0 && <EmptyState title="No recent activity" />}
              {teamActivity.slice(0, 10).map(a => (
                <div key={a.id} className="flex gap-3">
                  <Avatar initials={users.find(u => u.id === a.actorId)?.avatar || '?'} size="xs" />
                  <div className="min-w-0">
                    <p className="text-sm text-slate-700">{a.description}</p>
                    <p className="text-xs text-slate-400">{timeAgo(a.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Tab: Tasks */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <button onClick={() => setViewMode('kanban')} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-all', viewMode === 'kanban' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200')}>
                <LayoutGrid size={14} /> Kanban
              </button>
              <button onClick={() => setViewMode('table')} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-all', viewMode === 'table' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200')}>
                <List size={14} /> Table
              </button>
            </div>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as any)} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white">
              <option value="all">All statuses</option>
              <option value="backlog">Backlog</option>
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="in_review">In Review</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {viewMode === 'kanban' ? (
            <KanbanBoard tasks={filteredTasks} allowDrag={isCEO || isLeadHere || true} />
          ) : (
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
                      <th className="px-5 py-3 font-medium">Task</th>
                      <th className="px-3 py-3 font-medium">Assignee</th>
                      <th className="px-3 py-3 font-medium">Priority</th>
                      <th className="px-3 py-3 font-medium">Status</th>
                      <th className="px-3 py-3 font-medium">Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTasks.map(t => (
                      <tr key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors">
                        <td className="px-5 py-3 font-medium text-slate-800">{t.title}</td>
                        <td className="px-3 py-3 text-slate-600">{t.assigneeIds.map(id => users.find(u => u.id === id)?.name?.split(' ')[0]).filter(Boolean).join(', ') || '—'}</td>
                        <td className="px-3 py-3"><PriorityBadge priority={t.priority} /></td>
                        <td className="px-3 py-3"><StatusBadge status={t.status} /></td>
                        <td className={cn('px-3 py-3', daysUntil(t.deadline) < 0 && t.status !== 'completed' ? 'text-red-600 font-medium' : 'text-slate-600')}>{formatDate(t.deadline)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Tab: Daily Updates */}
      {tab === 'updates' && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><FileText size={16} /> Daily Work Reports — {department}</h2>
            <span className="text-xs text-slate-400">{submittedToday.length} submitted today</span>
          </CardHeader>
          <div className="divide-y divide-slate-50">
            {deptReports.length === 0 && <EmptyState title="No reports yet" description="Team members' daily submissions will appear here." />}
            {deptReports.map(r => {
              const emp = users.find(u => u.id === r.employeeId);
              return (
                <div key={r.id} className="px-5 py-4 hover:bg-slate-50 transition-colors">
                  <div className="flex items-start gap-3">
                    <Avatar initials={emp?.avatar || '?'} size="md" name={emp?.name} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-slate-900">{emp?.name}</p>
                        <span className="text-xs text-slate-400">{formatDate(r.date)}</span>
                        <ReviewStatusBadge status={r.status} />
                        {r.isDraft && <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full">Draft</span>}
                      </div>
                      <p className="text-sm text-slate-600 mt-1 line-clamp-2"><strong className="font-medium text-slate-700">Worked on:</strong> {r.workedOn}</p>
                      <p className="text-xs text-slate-400 mt-1">
                        {r.evidences.length} evidence item{r.evidences.length === 1 ? '' : 's'} · {r.hoursSpent}h · submitted {timeAgo(r.submittedAt)}
                      </p>
                    </div>
                    {(isCEO || isLeadHere) && (
                      <button onClick={() => navigate('/reviews')} className="text-xs px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 transition-colors flex items-center gap-1.5 flex-shrink-0">
                        <Send size={12} /> Review
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Tab: Projects */}
      {tab === 'projects' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {deptProjects.length === 0 && <EmptyState title="No projects" description="This team isn't part of any project yet." />}
          {deptProjects.map(p => (
            <Card key={p.id} hover onClick={() => navigate(`/projects/${p.id}`)}>
              <div className="p-5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold text-slate-900">{p.title}</h3>
                  {p.isCrossTeam && <span className="px-2 py-0.5 bg-violet-50 text-violet-600 rounded-full text-[10px] font-semibold uppercase">Cross-team</span>}
                </div>
                <p className="text-sm text-slate-500 line-clamp-2">{p.description}</p>
                <div className="flex items-center gap-1.5 mt-3">
                  {p.departmentIds.map(d => (
                    <span key={d} className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full text-xs">{d}</span>
                  ))}
                </div>
                <p className="text-xs text-slate-400 mt-3">Deadline: {formatDate(p.deadline)}</p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Tab: Members */}
      {tab === 'members' && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Users size={16} /> Team Members</h2>
            {(isCEO || isLeadHere) && (
              <button onClick={() => navigate('/employees')} className="text-xs text-indigo-600 font-medium hover:text-indigo-800">Manage members</button>
            )}
          </CardHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-5">
            {deptUsers.map(u => (
              <div key={u.id} onClick={() => navigate(`/employees/${u.id}`)} className="flex items-center gap-3 border border-slate-200 rounded-xl p-3 hover:border-indigo-300 hover:shadow-sm transition-all cursor-pointer">
                <Avatar initials={u.avatar} size="lg" name={u.name} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{u.name}</p>
                  <p className="text-xs text-slate-500 truncate">{u.designation}</p>
                  <span className={cn('inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium', u.role === 'team_lead' ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-500')}>
                    {u.role === 'team_lead' ? 'Team Lead' : 'Member'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Tab: Activity */}
      {tab === 'activity' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Activity size={16} /> All Team Activity</h2></CardHeader>
          <div className="p-5 space-y-4">
            {teamActivity.length === 0 && <EmptyState title="No activity yet" />}
            {teamActivity.map(a => (
              <div key={a.id} className="flex gap-3">
                <Avatar initials={users.find(u => u.id === a.actorId)?.avatar || '?'} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-700">{a.description}</p>
                  <p className="text-xs text-slate-400">{timeAgo(a.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} defaultDepartment={department} />
    </div>
  );
};

export default TeamWorkspace;
