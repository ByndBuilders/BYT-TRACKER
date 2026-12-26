import React, { useState, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Users, FolderKanban, CheckSquare, CheckCircle2, AlertTriangle,
  FileClock, Plus, Activity, CalendarClock, BarChart3, LayoutGrid,
  ListFilter, ArrowRight, Zap, Briefcase, UserPlus, ClipboardCheck, UserCircle
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { StatsCard } from '../ui/StatsCard';
import { Card, CardHeader } from '../ui/Card';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Tabs } from '../ui/Tabs';
import { PriorityBadge, StatusBadge, OverdueBadge, ReviewStatusBadge } from '../tasks/TaskBits';
import { cn, timeAgo, formatDate, daysUntil } from '../../utils/helpers';
import TaskCreateModal from '../tasks/TaskCreateModal';

export const CEOOverview: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    tasks, users, teams, reports, projects, activityFeed,
  } = useApp();
  const navigate = useNavigate();

  const [activityFilter, setActivityFilter] = useState('all');
  const [chartRange, setChartRange] = useState<'week' | 'month'>('week');
  const [chartDept, setChartDept] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [personId, setPersonId] = useState('all');

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // ── Per-person focus ─────────────────────────────────────────────────────
  const person = personId === 'all' ? null : users.find(u => u.id === personId) || null;
  const scopedTasks = useMemo(
    () => (person ? tasks.filter(t => t.assigneeIds.includes(person.id)) : tasks),
    [tasks, person]
  );
  const scopedReports = useMemo(
    () => (person ? reports.filter(r => r.employeeId === person.id) : reports),
    [reports, person]
  );
  const scopedFeed = useMemo(
    () => (person ? activityFeed.filter(a => a.actorId === person.id) : activityFeed),
    [activityFeed, person]
  );
  const peopleByDept = useMemo(() => {
    const active = users.filter(u => u.active).sort((a, b) => a.name.localeCompare(b.name));
    const depts = Array.from(new Set(active.map(u => u.department)));
    return depts.map(dept => ({ dept, people: active.filter(u => u.department === dept) }));
  }, [users]);

  // ── Metrics ──────────────────────────────────────────────────────────────
  const activeEmployees = users.filter(u => u.active && u.role !== 'ceo');
  const inProgress = scopedTasks.filter(t => t.status === 'in_progress');
  const completedThisWeek = scopedTasks.filter(t =>
    t.status === 'completed' &&
    Date.now() - new Date(t.updatedAt).getTime() < 7 * 86400000
  );
  const overdueTasks = scopedTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0);
  const pendingReviews = scopedReports.filter(r => !r.isDraft && r.status === 'pending');
  const hoursThisWeek = Math.round(scopedReports
    .filter(r => !r.isDraft && Date.now() - new Date(r.submittedAt).getTime() < 7 * 86400000)
    .reduce((sum, r) => sum + (r.hoursSpent || 0), 0) * 10) / 10;
  const lastReport = [...scopedReports]
    .filter(r => !r.isDraft)
    .sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt))[0];
  const personLead = person ? users.find(u => u.id === teams.find(t => t.name === person.department)?.leadId) : undefined;
  const personOpenTasks = person
    ? scopedTasks.filter(t => t.status !== 'completed').sort((a, b) => +new Date(a.deadline) - +new Date(b.deadline)).slice(0, 6)
    : [];

  // ── Team stats grid ─────────────────────────────────────────────────────
  const teamStats = useMemo(() => teams.map(team => {
    const dept = team.name;
    const deptTasks = tasks.filter(t => t.department === dept);
    const active = deptTasks.filter(t => t.status === 'in_progress');
    const done = deptTasks.filter(t => t.status === 'completed');
    const overdue = deptTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0);
    const completion = deptTasks.length ? Math.round((done.length / deptTasks.length) * 100) : 0;
    const lastActivity = activityFeed
      .filter(a => users.find(u => u.id === a.actorId)?.department === dept)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
    return {
      team, active: active.length, done: done.length, overdue: overdue.length,
      completion, members: team.memberIds.length,
      lastActivity: lastActivity ? timeAgo(lastActivity.createdAt) : 'No recent activity',
    };
  }), [teams, tasks, activityFeed, users]);

  // ── Activity feed w/ filter ──────────────────────────────────────────────
  const feedFilterMap: Record<string, string[]> = {
    all: ['task_update', 'submission', 'deadline', 'collaboration', 'general'],
    tasks: ['task_update'],
    submissions: ['submission'],
    deadlines: ['deadline'],
    collaboration: ['collaboration'],
  };
  const filteredFeed = scopedFeed
    .filter(a => feedFilterMap[activityFilter].includes(a.type))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, 12);

  const feedIconFor = (type: string) => {
    switch (type) {
      case 'submission': return <FileClock size={14} className="text-emerald-600" />;
      case 'task_update': return <CheckSquare size={14} className="text-indigo-600" />;
      case 'deadline': return <AlertTriangle size={14} className="text-red-500" />;
      case 'collaboration': return <Users size={14} className="text-violet-600" />;
      default: return <Activity size={14} className="text-slate-500" />;
    }
  };

  // ── Deadlines ────────────────────────────────────────────────────────────
  const upcoming = scopedTasks
    .filter(t => t.status !== 'completed')
    .sort((a, b) => +new Date(a.deadline) - +new Date(b.deadline));
  const dueToday = upcoming.filter(t => daysUntil(t.deadline) === 0);
  const dueTomorrow = upcoming.filter(t => daysUntil(t.deadline) === 1);
  const dueThisWeek = upcoming.filter(t => daysUntil(t.deadline) > 1 && daysUntil(t.deadline) <= 7);
  const overdueList = upcoming.filter(t => daysUntil(t.deadline) < 0);

  const [deadlineTab, setDeadlineTab] = useState('today');
  const deadlineTabs = [
    { id: 'today', label: 'Due Today', count: dueToday.length },
    { id: 'tomorrow', label: 'Due Tomorrow', count: dueTomorrow.length },
    { id: 'week', label: 'This Week', count: dueThisWeek.length },
    { id: 'overdue', label: 'Overdue', count: overdueList.length },
    { id: 'all', label: 'Upcoming', count: upcoming.length },
  ];
  const deadlineList =
    deadlineTab === 'today' ? dueToday :
    deadlineTab === 'tomorrow' ? dueTomorrow :
    deadlineTab === 'week' ? dueThisWeek :
    deadlineTab === 'overdue' ? overdueList : upcoming.slice(0, 10);

  // ── Completion chart data ────────────────────────────────────────────────
  const chartData = useMemo(() => {
    const buckets = chartRange === 'week' ? 7 : 30;
    const todayD = new Date();
    return Array.from({ length: buckets }, (_, i) => {
      const day = new Date(todayD);
      day.setDate(day.getDate() - (buckets - 1 - i));
      const dayStart = new Date(day); dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(day); dayEnd.setHours(23, 59, 59, 999);
      let dayTasks = scopedTasks.filter(t => {
        const updated = new Date(t.updatedAt);
        return t.status === 'completed' && updated >= dayStart && updated <= dayEnd;
      });
      if (chartDept !== 'all') dayTasks = dayTasks.filter(t => t.department === chartDept);
      let dayReports = scopedReports.filter(r => {
        const sub = new Date(r.submittedAt);
        return !r.isDraft && sub >= dayStart && sub <= dayEnd;
      });
      if (chartDept !== 'all') {
        const deptIds = users.filter(u => u.department === chartDept).map(u => u.id);
        dayReports = dayReports.filter(r => deptIds.includes(r.employeeId));
      }
      return {
        date: day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        completed: dayTasks.length,
        reports: dayReports.length,
      };
    });
  }, [chartRange, chartDept, scopedTasks, scopedReports, users]);

  // An empty id is a workspace with nobody leading it yet, not a missing person.
  const userName = (id: string) => users.find(u => u.id === id)?.name || (id ? 'Unknown' : 'No lead yet');
  const userAvatar = (id: string) => users.find(u => u.id === id)?.avatar || '?';

  const quickActions = [
    { label: 'Create Task', icon: <Plus size={15} />, action: () => setCreateOpen(true) },
    { label: 'New Project', icon: <Briefcase size={15} />, action: () => navigate('/projects?create=1') },
    { label: 'Add Employee', icon: <UserPlus size={15} />, action: () => navigate('/employees?create=1') },
    { label: 'Create Team', icon: <Users size={15} />, action: () => navigate('/workspace') },
    { label: 'Review Submissions', icon: <ClipboardCheck size={15} />, action: () => navigate('/reviews') },
    { label: 'View Analytics', icon: <BarChart3 size={15} />, action: () => navigate('/analytics') },
  ];

  return (
    <div className="space-y-7">
      {/* Welcome */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{greeting}, {currentUser?.name.split(' ')[0]}</h1>
          <p className="text-sm text-slate-500 mt-1">Here's what's happening across your organization today.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm">
            <UserCircle size={15} className="text-slate-400" />
            <select
              value={personId}
              onChange={e => setPersonId(e.target.value)}
              className="text-sm bg-transparent outline-none text-slate-700 max-w-48"
              aria-label="Filter dashboard by person"
            >
              <option value="all">Everyone</option>
              {peopleByDept.map(({ dept, people }) => (
                <optgroup key={dept} label={dept}>
                  {people.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <button onClick={() => setCreateOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <Zap size={15} /> New
          </button>
        </div>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {person ? (
          <>
            <StatsCard title="Assigned Tasks" value={scopedTasks.length} icon={<ListFilter size={18} className="text-indigo-600" />} iconBg="bg-indigo-50" />
            <StatsCard title="Hours This Week" value={`${hoursThisWeek}h`} icon={<FileClock size={18} className="text-sky-600" />} iconBg="bg-sky-50" />
            <StatsCard title="Tasks In Progress" value={inProgress.length} icon={<Activity size={18} className="text-violet-600" />} iconBg="bg-violet-50" />
            <StatsCard title="Completed This Week" value={completedThisWeek.length} icon={<CheckCircle2 size={18} className="text-emerald-600" />} iconBg="bg-emerald-50" />
            <StatsCard title="Overdue Tasks" value={overdueTasks.length} icon={<AlertTriangle size={18} className="text-red-600" />} iconBg="bg-red-50" />
            <StatsCard title="Reports Pending Review" value={pendingReviews.length} icon={<ClipboardCheck size={18} className="text-amber-600" />} iconBg="bg-amber-50" />
          </>
        ) : (
          <>
            <StatsCard title="Total Employees" value={activeEmployees.length} icon={<Users size={18} className="text-indigo-600" />} iconBg="bg-indigo-50" change={{ value: 8, label: 'vs last quarter' }} />
            <StatsCard title="Active Teams" value={teams.length} icon={<FolderKanban size={18} className="text-violet-600" />} iconBg="bg-violet-50" />
            <StatsCard title="Tasks In Progress" value={inProgress.length} icon={<Activity size={18} className="text-sky-600" />} iconBg="bg-sky-50" change={{ value: 12, label: 'vs last week' }} />
            <StatsCard title="Completed This Week" value={completedThisWeek.length} icon={<CheckCircle2 size={18} className="text-emerald-600" />} iconBg="bg-emerald-50" change={{ value: 20, label: 'vs last week' }} />
            <StatsCard title="Overdue Tasks" value={overdueTasks.length} icon={<AlertTriangle size={18} className="text-red-600" />} iconBg="bg-red-50" change={{ value: -5, label: 'vs last week' }} />
            <StatsCard title="Pending Reviews" value={pendingReviews.length} icon={<FileClock size={18} className="text-amber-600" />} iconBg="bg-amber-50" />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Person focus (when a single person is selected) or team performance */}
        {person && (
          <Card className="xl:col-span-2">
            <CardHeader className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2"><UserCircle size={16} /> {person.name}</h2>
              <Link to={`/employees/${person.id}`} className="text-xs text-indigo-600 font-medium hover:text-indigo-800 flex items-center gap-1">
                Open profile <ArrowRight size={12} />
              </Link>
            </CardHeader>
            <div className="p-5">
              <div className="flex flex-wrap items-center gap-4">
                <Avatar initials={person.avatar} size="lg" name={person.name} />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-slate-900">{person.name}</p>
                  <p className="text-sm text-slate-500">{person.designation} · {person.department}</p>
                  {personLead && <p className="text-xs text-slate-400 mt-0.5">Reports to {personLead.name}</p>}
                </div>
                <div className="ml-auto grid grid-cols-3 gap-5 text-center">
                  <div>
                    <p className="text-lg font-bold text-slate-800">{scopedTasks.filter(t => t.status !== 'completed').length}</p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">Open</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-emerald-600">{scopedTasks.filter(t => t.status === 'completed').length}</p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">Done</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-indigo-600">{hoursThisWeek}h</p>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">This week</p>
                  </div>
                </div>
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Their open tasks</p>
                {personOpenTasks.length === 0 ? (
                  <p className="text-sm text-slate-400">No open tasks assigned.</p>
                ) : (
                  <div className="divide-y divide-slate-50 border border-slate-100 rounded-xl overflow-hidden">
                    {personOpenTasks.map(t => (
                      <div key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 cursor-pointer transition-colors">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                          <p className="text-xs text-slate-400">
                            {t.department}{t.projectId ? ` · ${projects.find(p => p.id === t.projectId)?.title || 'Project'}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <PriorityBadge priority={t.priority} />
                          <span className={cn('text-xs', daysUntil(t.deadline) < 0 ? 'text-red-600 font-medium' : 'text-slate-500')}>{formatDate(t.deadline)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Latest daily update</p>
                {lastReport ? (
                  <div className="border border-slate-100 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-800">{formatDate(lastReport.date)}</span>
                      <ReviewStatusBadge status={lastReport.status} />
                      <span className="text-xs text-slate-400 ml-auto">{lastReport.hoursSpent}h logged</span>
                    </div>
                    <p className="text-sm text-slate-600 mt-1 line-clamp-2">{lastReport.accomplishments}</p>
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">No daily updates submitted yet.</p>
                )}
              </div>
            </div>
          </Card>
        )}

        {!person && (
        <Card className="xl:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><LayoutGrid size={16} /> Team Performance</h2>
            <Link to="/employees" className="text-xs text-indigo-600 font-medium hover:text-indigo-800 flex items-center gap-1">
              View employees <ArrowRight size={12} />
            </Link>
          </CardHeader>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {teamStats.map(({ team, active, done, overdue, completion, members, lastActivity }) => (
              <div
                key={team.id}
                onClick={() => navigate(`/team/${team.name.toLowerCase()}`)}
                className="border border-slate-200 rounded-xl p-4 hover:border-indigo-300 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-white text-xs font-bold')}>
                      {team.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{team.name}</p>
                      <p className="text-xs text-slate-500">Lead: {userName(team.leadId)}</p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-400">{lastActivity}</span>
                </div>
                <div className="grid grid-cols-4 gap-2 mb-3 text-center">
                  <div><p className="text-base font-bold text-slate-800">{members}</p><p className="text-[10px] text-slate-400 uppercase tracking-wide">Members</p></div>
                  <div><p className="text-base font-bold text-indigo-600">{active}</p><p className="text-[10px] text-slate-400 uppercase tracking-wide">Active</p></div>
                  <div><p className="text-base font-bold text-emerald-600">{done}</p><p className="text-[10px] text-slate-400 uppercase tracking-wide">Done</p></div>
                  <div><p className={cn('text-base font-bold', overdue > 0 ? 'text-red-500' : 'text-slate-300')}>{overdue}</p><p className="text-[10px] text-slate-400 uppercase tracking-wide">Overdue</p></div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">Progress</span>
                    <span className="font-medium text-slate-700">{completion}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-500 rounded-full transition-all duration-500" style={{ width: `${completion}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
        )}

        {/* Activity feed */}
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Activity size={16} /> Today's Activity</h2>
          </CardHeader>
          <div className="px-4 pt-3">
            <div className="flex flex-wrap gap-1.5 mb-2">
              {[
                { id: 'all', label: 'All' }, { id: 'tasks', label: 'Tasks' },
                { id: 'submissions', label: 'Submissions' }, { id: 'deadlines', label: 'Deadlines' },
                { id: 'collaboration', label: 'Collaboration' },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setActivityFilter(f.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-xs font-medium transition-colors',
                    activityFilter === f.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[480px] overflow-y-auto px-5 py-4 space-y-4">
            {filteredFeed.length === 0 && (
              <EmptyState title="No activity" description="Nothing matches this filter yet." />
            )}
            {filteredFeed.map(event => (
              <div key={event.id} className="flex gap-3">
                <Avatar initials={userAvatar(event.actorId)} size="sm" name={userName(event.actorId)} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-800 leading-snug">{event.description}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {feedIconFor(event.type)}
                    <span className="text-xs text-slate-400">{timeAgo(event.createdAt)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Deadlines + chart */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><CalendarClock size={16} /> Deadline Overview</h2>
            <ListFilter size={15} className="text-slate-400" />
          </CardHeader>
          <div className="px-5 pt-3">
            <Tabs tabs={deadlineTabs} activeTab={deadlineTab} onChange={setDeadlineTab} />
          </div>
          <div className="px-5 py-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
                  <th className="pb-2 font-medium">Employee</th>
                  <th className="pb-2 font-medium">Task</th>
                  <th className="pb-2 font-medium">Deadline</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {deadlineList.length === 0 && (
                  <tr><td colSpan={4} className="py-8 text-center text-slate-400">Nothing due in this window. 🎉</td></tr>
                )}
                {deadlineList.map(task => {
                  const assignee = task.assigneeIds[0] ? userName(task.assigneeIds[0]) : 'Unassigned';
                  const late = daysUntil(task.deadline) < 0;
                  return (
                    <tr
                      key={task.id}
                      className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors"
                      onClick={() => navigate(`/tasks/${task.id}`)}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <Avatar initials={userAvatar(task.assigneeIds[0] || '')} size="xs" />
                          <span className="text-slate-700">{assignee}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 max-w-52">
                        <p className="truncate text-slate-800 font-medium">{task.title}</p>
                        <p className="text-xs text-slate-400">{task.department}</p>
                      </td>
                      <td className={cn('py-2.5 pr-3 whitespace-nowrap', late && 'text-red-600 font-medium')}>{formatDate(task.deadline)}</td>
                      <td className="py-2.5">{late ? <OverdueBadge /> : <StatusBadge status={task.status} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><BarChart3 size={16} /> Work Completion</h2>
            <div className="flex gap-2">
              <select value={chartRange} onChange={e => setChartRange(e.target.value as 'week' | 'month')} className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white">
                <option value="week">Week</option>
                <option value="month">Month</option>
              </select>
              <select value={chartDept} onChange={e => setChartDept(e.target.value)} className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white">
                <option value="all">All departments</option>
                {teams.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
              </select>
            </div>
          </CardHeader>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="gCompleted" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval={chartRange === 'week' ? 0 : 4} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Area type="monotone" dataKey="completed" name="Tasks completed" stroke="#6366f1" strokeWidth={2} fill="url(#gCompleted)" />
                <Area type="monotone" dataKey="reports" name="Reports submitted" stroke="#10b981" strokeWidth={2} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
            <p className="text-xs text-slate-400 mt-3">
              Task completion and report submission counts over time. These are activity metrics, not productivity measures.
            </p>
          </div>
        </Card>
      </div>

      {/* Quick actions */}
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Zap size={16} /> Quick Actions</h2>
        </CardHeader>
        <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickActions.map(a => (
            <button
              key={a.label}
              onClick={a.action}
              className="flex flex-col items-center gap-2 px-3 py-4 border border-slate-200 rounded-xl hover:border-indigo-300 hover:bg-indigo-50/40 transition-all text-slate-600 hover:text-indigo-700"
            >
              {a.icon}
              <span className="text-xs font-medium">{a.label}</span>
            </button>
          ))}
        </div>
      </Card>

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
};

export default CEOOverview;
