import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, Briefcase, CalendarDays, CheckCircle2, FileText, FolderKanban, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { StatusBadge, PriorityBadge } from '../components/tasks/TaskBits';
import { formatDate, daysUntil, cn } from '../utils/helpers';

const ProfilePage: React.FC = () => {
  const { currentUser } = useAuth();
  const { tasks, reports, projects, users } = useApp();
  const navigate = useNavigate();

  if (!currentUser) return null;

  const myTasks = tasks.filter(t => t.assigneeIds.includes(currentUser.id));
  const completed = myTasks.filter(t => t.status === 'completed');
  const overdue = myTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0);
  const myReports = reports.filter(r => r.employeeId === currentUser.id && !r.isDraft);
  const myProjects = projects.filter(p => p.memberIds.includes(currentUser.id));
  const manager = users.find(u => u.id === currentUser.managerId);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <button onClick={() => navigate('/settings')} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors">
          <Settings size={15} /> Edit in Settings
        </button>
      </div>

      <Card>
        <div className="p-6 flex flex-wrap items-start gap-5">
          <Avatar initials={currentUser.avatar} size="xl" className="w-20 h-20 text-2xl" />
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-bold text-slate-900">{currentUser.name}</h2>
            <p className="text-sm text-slate-500">{currentUser.designation} · {currentUser.department}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-xs text-slate-500">
              <span className="flex items-center gap-1.5"><Mail size={12} /> {currentUser.email}</span>
              <span className="flex items-center gap-1.5"><Briefcase size={12} /> Manager: {manager?.name || '—'}</span>
              <span className="flex items-center gap-1.5"><CalendarDays size={12} /> Joined {formatDate(currentUser.joinDate)}</span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3 text-center">
            <div><p className="text-xl font-bold text-slate-900">{myTasks.length}</p><p className="text-[10px] text-slate-400 uppercase">Tasks</p></div>
            <div><p className="text-xl font-bold text-emerald-600">{completed.length}</p><p className="text-[10px] text-slate-400 uppercase">Done</p></div>
            <div><p className={cn('text-xl font-bold', overdue.length ? 'text-red-500' : 'text-slate-300')}>{overdue.length}</p><p className="text-[10px] text-slate-400 uppercase">Overdue</p></div>
            <div><p className="text-xl font-bold text-indigo-600">{myReports.length}</p><p className="text-[10px] text-slate-400 uppercase">Reports</p></div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><CheckCircle2 size={16} /> My Tasks</h2></CardHeader>
          <div className="divide-y divide-slate-50">
            {myTasks.length === 0 && <p className="text-sm text-slate-400 px-5 py-6 text-center">No tasks assigned.</p>}
            {myTasks.map(t => (
              <div key={t.id} onClick={() => navigate(`/tasks/${t.id}`)} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                  <p className="text-xs text-slate-400">Due {formatDate(t.deadline)}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <PriorityBadge priority={t.priority} />
                  <StatusBadge status={t.status} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><FileText size={16} /> Recent Reports</h2></CardHeader>
            <div className="divide-y divide-slate-50">
              {myReports.length === 0 && <p className="text-sm text-slate-400 px-5 py-6 text-center">No reports submitted yet.</p>}
              {myReports.slice(0, 5).map(r => (
                <div key={r.id} className="px-5 py-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-800">{formatDate(r.date)}</p>
                    <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium',
                      r.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : r.status === 'changes_requested' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700')}>
                      {r.status === 'approved' ? 'Approved' : r.status === 'changes_requested' ? 'Changes requested' : 'Pending'}
                    </span>
                  </div>
                  {r.feedback && <p className="text-xs text-slate-500 mt-1 line-clamp-2">Feedback: {r.feedback}</p>}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><FolderKanban size={16} /> My Projects</h2></CardHeader>
            <div className="divide-y divide-slate-50">
              {myProjects.length === 0 && <p className="text-sm text-slate-400 px-5 py-6 text-center">No projects.</p>}
              {myProjects.map(p => (
                <div key={p.id} onClick={() => navigate(`/projects/${p.id}`)} className="px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                  <p className="text-sm font-medium text-slate-800">{p.title}</p>
                  <p className="text-xs text-slate-400">{p.departmentIds.join(' · ')}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
