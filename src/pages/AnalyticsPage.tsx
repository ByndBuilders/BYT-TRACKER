import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2 } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { visibleTasks, visibleReports, visibleUsers } from '../utils/permissions';
import { cn, daysUntil, formatDate } from '../utils/helpers';

const PIE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#0ea5e9'];

const AnalyticsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { tasks, users, reports, teams } = useApp();  const navigate = useNavigate();
  const [range, setRange] = useState<'7' | '30'>('7');

  if (!currentUser) return null;
  const isCEO = currentUser.role === 'ceo';

  const scopedTasks = visibleTasks(currentUser, tasks);
  const scopedReports = visibleReports(currentUser, reports, users);
  const scopedUsers = visibleUsers(currentUser, users).filter(u => u.role !== 'ceo');
  const scopedUsersAll = isCEO ? users.filter(u => u.role !== 'ceo') : scopedUsers;

  // Completion over time (line)
  const completionTrend = useMemo(() => {
    const days = Number(range);
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (days - 1 - i));
      const start = new Date(d); start.setHours(0, 0, 0, 0);
      const end = new Date(d); end.setHours(23, 59, 59, 999);
      const completed = scopedTasks.filter(t => {
        const u = new Date(t.updatedAt);
        return t.status === 'completed' && u >= start && u <= end;
      }).length;
      const submitted = scopedReports.filter(r => {
        const s = new Date(r.submittedAt);
        return s >= start && s <= end;
      }).length;
      return {
        date: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        completed,
        reportsSubmitted: submitted,
      };
    });
  }, [range, scopedTasks, scopedReports]);

  // Team-wise completion (bar)
  const teamCompletion = useMemo(() => {
    const depts = isCEO
      ? teams.map(t => t.name)
      : [currentUser.department];
    return depts.map(dept => {
      const deptTasks = tasks.filter(t => t.department === dept);
      const done = deptTasks.filter(t => t.status === 'completed').length;
      const overdue = deptTasks.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0).length;
      return {
        name: dept.slice(0, 4),
        department: dept,
        completed: done,
        overdue,
      };
    });
  }, [tasks, isCEO, currentUser]);

  // Status distribution (pie)
  const statusDist = useMemo(() => {
    const counts: Record<string, number> = { Backlog: 0, 'To Do': 0, 'In Progress': 0, 'In Review': 0, Completed: 0 };
    scopedTasks.forEach(t => {
      const key = { backlog: 'Backlog', todo: 'To Do', in_progress: 'In Progress', in_review: 'In Review', completed: 'Completed' }[t.status];
      counts[key]++;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [scopedTasks]);

  // Workload distribution per employee (bar)
  const workload = useMemo(() => {
    const rows = scopedUsersAll.map(u => {
      const assigned = scopedTasks.filter(t => t.assigneeIds.includes(u.id));
      return {
        name: u.name.split(' ')[0],
        employeeId: u.id,
        active: assigned.filter(t => t.status !== 'completed').length,
        completed: assigned.filter(t => t.status === 'completed').length,
        overdue: assigned.filter(t => t.status !== 'completed' && daysUntil(t.deadline) < 0).length,
        reports: reports.filter(r => r.employeeId === u.id && !r.isDraft).length,
      };
    }).sort((a, b) => b.active - a.active);
    return rows;
  }, [scopedUsersAll, scopedTasks, reports]);

  // Submission rate (last 7 days)
  const submissionRate = useMemo(() => {
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (6 - i));
      const ds = d.toISOString().split('T')[0];
      const expected = scopedUsersAll.length;
      const submitted = scopedUsersAll.filter(u =>
        scopedReports.some(r => r.employeeId === u.id && !r.isDraft && r.date === ds)
      ).length;
      return {
        date: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        rate: expected ? Math.round((submitted / expected) * 100) : 0,
      };
    });
    return week;
  }, [scopedUsersAll, scopedReports]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isCEO ? 'Organization Analytics' : `${currentUser.department} Analytics`}</h1>
          <p className="text-sm text-slate-500 mt-1">
            Activity and task-tracking metrics. These numbers do not by themselves measure employee productivity.
          </p>
        </div>
        <select value={range} onChange={e => setRange(e.target.value as '7' | '30')} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>

      {/* Trend charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Task completion over time</h2></CardHeader>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={completionTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval={range === '30' ? 4 : 0} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="completed" name="Tasks completed" stroke="#6366f1" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="reportsSubmitted" name="Reports submitted" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Daily report submission rate</h2></CardHeader>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={submissionRate}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} unit="%" domain={[0, 100]} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} formatter={(v: any) => [`${v}%`, 'Submitted']} />
                <Line type="monotone" dataKey="rate" name="Submission rate" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Team completion */}
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Team-wise completion & overdue</h2></CardHeader>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={teamCompletion}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="completed" name="Completed" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="overdue" name="Overdue" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Status distribution */}
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Task status distribution</h2></CardHeader>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={statusDist} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                  {statusDist.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Workload table */}
      <Card>
        <CardHeader>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><BarChart2 size={16} /> Workload distribution</h2>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
                <th className="px-5 py-3 font-medium">Employee</th>
                <th className="px-3 py-3 font-medium">Department</th>
                <th className="px-3 py-3 font-medium">Active tasks</th>
                <th className="px-3 py-3 font-medium">Completed</th>
                <th className="px-3 py-3 font-medium">Overdue</th>
                <th className="px-3 py-3 font-medium">Reports</th>
                <th className="px-3 py-3 font-medium">Current load</th>
              </tr>
            </thead>
            <tbody>
              {workload.map(w => {
                const u = users.find(x => x.id === w.employeeId)!;
                const load = Math.min(100, w.active * 20);
                return (
                  <tr key={w.employeeId} onClick={() => navigate(`/employees/${w.employeeId}`)} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar initials={u.avatar} size="xs" />
                        <span className="font-medium text-slate-800">{w.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-600">{u.department}</td>
                    <td className="px-3 py-3 font-medium text-indigo-600">{w.active}</td>
                    <td className="px-3 py-3 text-emerald-600">{w.completed}</td>
                    <td className={cn('px-3 py-3', w.overdue ? 'text-red-600 font-medium' : 'text-slate-400')}>{w.overdue}</td>
                    <td className="px-3 py-3 text-slate-600">{w.reports}</td>
                    <td className="px-3 py-3 w-40">
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={cn('h-full rounded-full', load > 80 ? 'bg-red-400' : load > 50 ? 'bg-amber-400' : 'bg-emerald-400')} style={{ width: `${load}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-xs text-slate-400 border-t border-slate-100">
          "Current load" reflects the number of in-flight tasks, not hours worked or output quality. Treat these as workload signals only.
        </p>
      </Card>
    </div>
  );
};

export default AnalyticsPage;
