import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, FolderKanban, Activity, Mail, CalendarDays, Briefcase, ShieldOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleUsers, visibleTasks, visibleReports } from '../utils/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { StatusBadge, PriorityBadge } from '../components/tasks/TaskBits';
import { formatDate, daysUntil, timeAgo, cn } from '../utils/helpers';

const EmployeeProfilePage: React.FC = () => {
  const { userId } = useParams<{ userId: string }>();
  const { currentUser } = useAuth();
  const { users, tasks, reports, projects, activityFeed } = useApp();
  const navigate = useNavigate();

  if (!currentUser) return null;

  const user = users.find(u => u.id === userId);
  const allowed = user ? visibleUsers(currentUser, users).some(u => u.id === user.id) : false;

  if (!user || !allowed) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <ShieldOff size={40} className="text-slate-300 mb-4" />
        <h1 className="text-xl font-bold text-slate-900">Profile not available</h1>
        <p className="text-sm text-slate-500 mt-2">This employee is outside your permission scope.</p>
        <button onClick={() => navigate('/employees')} className="mt-6 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">Back</button>
      </div>
    );
  }

  const assignedTasks = visibleTasks(currentUser, tasks).filter(t => t.assigneeIds.includes(user.id));
  const completedTasks = assignedTasks.filter(t => t.status === 'completed');
  const overdue = assignedTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0);
  const userReports = visibleReports(currentUser, reports, users).filter(r => r.employeeId === user.id && !r.isDraft);
  const userProjects = projects.filter(p => p.memberIds.includes(user.id));
  const manager = users.find(u => u.id === user.managerId);
  const reportsDirect = currentUser.role === 'ceo'
    ? reports.filter(r => r.employeeId === user.id && !r.isDraft)
    : userReports;
  const userActivity = activityFeed.filter(a => a.actorId === user.id);

  return (
    <div className="space-y-6 max-w-6xl">
      <button onClick={() => navigate('/employees')} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
        <ArrowLeft size={15} /> Back to employees
      </button>

      {/* Header card */}
      <Card>
        <div className="p-6 flex flex-wrap items-start gap-5">
          <Avatar initials={user.avatar} size="xl" className="w-20 h-20 text-2xl" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">{user.name}</h1>
              <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium', user.role === 'team_lead' ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-500')}>
                {user.role === 'team_lead' ? 'Team Lead' : user.role === 'ceo' ? 'CEO' : 'Team Member'}
              </span>
              {!user.active && <span className="px-2 py-0.5 bg-slate-100 text-slate-400 rounded-full text-xs">Inactive</span>}
            </div>
            <p className="text-sm text-slate-500 mt-1">{user.designation} · {user.department}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-xs text-slate-500">
              <span className="flex items-center gap-1.5"><Mail size={12} /> {user.email}</span>
              <span className="flex items-center gap-1.5"><Briefcase size={12} /> Manager: {manager?.name || '—'}</span>
              <span className="flex items-center gap-1.5"><CalendarDays size={12} /> Joined {formatDate(user.joinDate)}</span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3 text-center">
            <div><p className="text-xl font-bold text-slate-900">{assignedTasks.length}</p><p className="text-[10px] text-slate-400 uppercase">Assigned</p></div>
            <div><p className="text-xl font-bold text-emerald-600">{completedTasks.length}</p><p className="text-[10px] text-slate-400 uppercase">Completed</p></div>
            <div><p className={cn('text-xl font-bold', overdue.length ? 'text-red-500' : 'text-slate-300')}>{overdue.length}</p><p className="text-[10px] text-slate-400 uppercase">Overdue</p></div>
            <div><p className="text-xl font-bold text-indigo-600">{reportsDirect.length}</p><p className="text-[10px] text-slate-400 uppercase">Reports</p></div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Assigned tasks */}
        <Card className="xl:col-span-2">
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><CheckCircle2 size={16} /> Assigned Tasks</h2></CardHeader>
          <div className="divide-y divide-slate-50">
            {assignedTasks.length === 0 && <p className="text-sm text-slate-400 px-5 py-6 text-center">No tasks assigned.</p>}
            {assignedTasks.map(t => (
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

        {/* Projects */}
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><FolderKanban size={16} /> Projects</h2></CardHeader>
          <div className="divide-y divide-slate-50">
            {userProjects.length === 0 && <p className="text-sm text-slate-400 px-5 py-6 text-center">No projects.</p>}
            {userProjects.map(p => (
              <div key={p.id} onClick={() => navigate(`/projects/${p.id}`)} className="px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                <p className="text-sm font-medium text-slate-800">{p.title}</p>
                <p className="text-xs text-slate-400">{p.departmentIds.join(' · ')}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Daily reports */}
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><FileText size={16} /> Daily Reports</h2></CardHeader>
          <div className="divide-y divide-slate-50">
            {reportsDirect.length === 0 && <p className="text-sm text-slate-400 px-5 py-6 text-center">No reports submitted.</p>}
            {reportsDirect.slice(0, 8).map(r => (
              <div key={r.id} className="px-5 py-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-800">{formatDate(r.date)}</p>
                  <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium',
                    r.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : r.status === 'changes_requested' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700')}>
                    {r.status === 'approved' ? 'Approved' : r.status === 'changes_requested' ? 'Changes requested' : 'Pending'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{r.accomplishments}</p>
              </div>
            ))}
          </div>
        </Card>

        {/* Activity */}
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Activity size={16} /> Recent Activity</h2></CardHeader>
          <div className="px-5 py-4 space-y-3">
            {userActivity.length === 0 && <p className="text-sm text-slate-400">No recorded activity.</p>}
            {userActivity.slice(0, 8).map(a => (
              <div key={a.id} className="flex gap-2 text-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-300 mt-1.5 flex-shrink-0" />
                <div>
                  <p className="text-slate-700">{a.description}</p>
                  <p className="text-xs text-slate-400">{timeAgo(a.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

export default EmployeeProfilePage;
