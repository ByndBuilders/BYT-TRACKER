import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckSquare, Activity, CheckCircle2, AlertTriangle, Clock,
  Send, CalendarClock, FolderKanban, MessageSquare
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { StatsCard } from '../ui/StatsCard';
import { Card, CardHeader } from '../ui/Card';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { PriorityBadge, StatusBadge, OverdueBadge } from '../tasks/TaskBits';
import { visibleTasks, visibleProjects } from '../../utils/permissions';
import { cn, formatDate, daysUntil, timeAgo } from '../../utils/helpers';
import DailyReportModal from '../reports/DailyReportModal';

export const EmployeeDashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const { tasks, reports, projects, activityFeed, users, notifications } = useApp();
  const navigate = useNavigate();
  const [reportOpen, setReportOpen] = useState(false);

  if (!currentUser) return null;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const myTasks = useMemo(() => visibleTasks(currentUser, tasks).filter(t => t.assigneeIds.includes(currentUser.id)), [tasks, currentUser]);
  const myProjects = visibleProjects(currentUser, projects);
  const myReports = reports.filter(r => r.employeeId === currentUser.id && !r.isDraft)
    .sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt));
  const todayStr = new Date().toISOString().split('T')[0];
  const submittedToday = myReports.some(r => r.date === todayStr);

  const inProgress = myTasks.filter(t => t.status === 'in_progress');
  const completed = myTasks.filter(t => t.status === 'completed');
  const pendingReview = myTasks.filter(t => t.status === 'in_review');
  const overdue = myTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0);

  const deadlines = myTasks
    .filter(t => t.status !== 'completed')
    .sort((a, b) => +new Date(a.deadline) - +new Date(b.deadline));

  const myNotifications = notifications.filter(n => n.userId === currentUser.id).slice(0, 6);
  const myActivity = activityFeed.filter(a => a.actorId === currentUser.id).slice(0, 5);

  const manager = users.find(u => u.id === currentUser.managerId);

  return (
    <div className="space-y-7">
      {/* Welcome + submit CTA */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{greeting}, {currentUser.name.split(' ')[0]}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {submittedToday
              ? "You've submitted today's work report. Thank you!"
              : "You haven't submitted today's work report yet."}
            {manager && <> Your manager is {manager.name}.</>}
          </p>
        </div>
        <button
          onClick={() => setReportOpen(true)}
          disabled={submittedToday}
          className={cn(
            'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm',
            submittedToday ? 'bg-emerald-100 text-emerald-700 cursor-default' : 'bg-indigo-600 text-white hover:bg-indigo-700'
          )}
        >
          {submittedToday ? <CheckCircle2 size={15} /> : <Send size={15} />}
          {submittedToday ? "Today's report submitted" : 'Submit Today’s Work'}
        </button>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <StatsCard title="Assigned Tasks" value={myTasks.length} icon={<CheckSquare size={18} className="text-indigo-600" />} iconBg="bg-indigo-50" />
        <StatsCard title="In Progress" value={inProgress.length} icon={<Activity size={18} className="text-sky-600" />} iconBg="bg-sky-50" />
        <StatsCard title="Completed" value={completed.length} icon={<CheckCircle2 size={18} className="text-emerald-600" />} iconBg="bg-emerald-50" />
        <StatsCard title="Pending Reviews" value={pendingReview.length} icon={<Clock size={18} className="text-violet-600" />} iconBg="bg-violet-50" />
        <StatsCard title="Overdue" value={overdue.length} icon={<AlertTriangle size={18} className="text-red-600" />} iconBg="bg-red-50" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* My tasks */}
        <Card className="xl:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><CheckSquare size={16} /> My Tasks</h2>
            <button onClick={() => navigate('/my-tasks')} className="text-xs text-indigo-600 font-medium hover:text-indigo-800">View all</button>
          </CardHeader>
          <div className="divide-y divide-slate-50">
            {myTasks.length === 0 && (
              <EmptyState title="No tasks assigned" description="When your manager assigns you work, it will appear here." />
            )}
            {myTasks.slice(0, 6).map(task => (
              <div
                key={task.id}
                onClick={() => navigate(`/tasks/${task.id}`)}
                className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{task.title}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <PriorityBadge priority={task.priority} />
                    {task.projectId && (
                      <span className="text-xs text-slate-400 flex items-center gap-1">
                        <FolderKanban size={11} /> {projects.find(p => p.id === task.projectId)?.title}
                      </span>
                    )}
                  </div>
                </div>
                <StatusBadge status={task.status} />
                <div className="text-right w-24">
                  <p className={cn('text-xs font-medium', daysUntil(task.deadline) < 0 ? 'text-red-600' : 'text-slate-600')}>
                    {formatDate(task.deadline)}
                  </p>
                  {task.status !== 'completed' && daysUntil(task.deadline) < 0 && <OverdueBadge />}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Deadlines timeline */}
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><CalendarClock size={16} /> My Deadlines</h2>
          </CardHeader>
          <div className="p-5 space-y-4">
            {deadlines.length === 0 && <EmptyState title="No upcoming deadlines" />}
            {deadlines.slice(0, 6).map(task => {
              const dd = daysUntil(task.deadline);
              return (
                <div key={task.id} className="flex gap-3">
                  <div className={cn(
                    'w-12 h-12 rounded-lg flex flex-col items-center justify-center flex-shrink-0 border',
                    dd < 0 ? 'bg-red-50 border-red-100 text-red-600' :
                    dd === 0 ? 'bg-amber-50 border-amber-100 text-amber-600' :
                    'bg-slate-50 border-slate-200 text-slate-600'
                  )}>
                    <span className="text-sm font-bold leading-none">{new Date(task.deadline).getDate()}</span>
                    <span className="text-[9px] uppercase">{new Date(task.deadline).toLocaleDateString('en-IN', { month: 'short' })}</span>
                  </div>
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => navigate(`/tasks/${task.id}`)}>
                    <p className="text-sm font-medium text-slate-800 truncate">{task.title}</p>
                    <p className={cn('text-xs mt-0.5', dd < 0 ? 'text-red-500' : dd === 0 ? 'text-amber-600' : 'text-slate-400')}>
                      {dd < 0 ? `${Math.abs(dd)} days overdue` : dd === 0 ? 'Due today' : dd === 1 ? 'Due tomorrow' : `${dd} days left`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent reports */}
        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Send size={16} /> Recent Reports</h2>
            <button onClick={() => navigate('/submissions')} className="text-xs text-indigo-600 font-medium hover:text-indigo-800">History</button>
          </CardHeader>
          <div className="divide-y divide-slate-50">
            {myReports.length === 0 && (
              <EmptyState title="No submissions yet" description="Submit your first daily report to keep your manager updated." action={
                <button onClick={() => setReportOpen(true)} className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700">Submit report</button>
              } />
            )}
            {myReports.slice(0, 4).map(r => (
              <div key={r.id} className="px-5 py-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-800">{formatDate(r.date)}</p>
                  <span className={cn(
                    'px-2 py-0.5 rounded-full text-xs font-medium',
                    r.status === 'approved' ? 'bg-emerald-50 text-emerald-700' :
                    r.status === 'changes_requested' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                  )}>
                    {r.status === 'approved' ? 'Approved' : r.status === 'changes_requested' ? 'Changes requested' : 'Pending'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{r.accomplishments}</p>
                {r.feedback && (
                  <p className="text-xs text-indigo-600 mt-1.5 flex items-start gap-1.5 bg-indigo-50/60 rounded-md px-2 py-1.5">
                    <MessageSquare size={12} className="mt-0.5 flex-shrink-0" /> {r.feedback}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>

        {/* My projects */}
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><FolderKanban size={16} /> My Projects</h2>
          </CardHeader>
          <div className="divide-y divide-slate-50">
            {myProjects.length === 0 && <EmptyState title="No projects" />}
            {myProjects.map(p => (
              <div key={p.id} onClick={() => navigate(`/projects/${p.id}`)} className="px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-800">{p.title}</p>
                  {p.isCrossTeam && <span className="px-1.5 py-0.5 bg-violet-50 text-violet-600 rounded text-[10px] font-semibold uppercase">Cross-team</span>}
                </div>
                <p className="text-xs text-slate-400 mt-1 truncate">{p.departmentIds.join(' · ')}</p>
              </div>
            ))}
          </div>
        </Card>

        {/* My activity / notifications */}
        <Card>
          <CardHeader>
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><MessageSquare size={16} /> My Activity</h2>
          </CardHeader>
          <div className="p-5 space-y-4">
            {myNotifications.map(n => (
              <div key={n.id} className="flex gap-3">
                <Avatar initials={currentUser.avatar} size="xs" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-800">{n.title}</p>
                  <p className="text-xs text-slate-500 line-clamp-2">{n.message}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{timeAgo(n.createdAt)}</p>
                </div>
              </div>
            ))}
            {myActivity.map(a => (
              <div key={a.id} className="flex gap-3">
                <Avatar initials={currentUser.avatar} size="xs" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-800">{a.description}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{timeAgo(a.createdAt)}</p>
                </div>
              </div>
            ))}
            {myNotifications.length === 0 && myActivity.length === 0 && <EmptyState title="No recent activity" />}
          </div>
        </Card>
      </div>

      <DailyReportModal open={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
};

export default EmployeeDashboard;
