import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CalendarDays, LayoutList, CalendarRange, CalendarCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleTasks, visibleProjects } from '../utils/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Tabs } from '../components/ui/Tabs';
import { PriorityBadge, StatusBadge, OverdueBadge } from '../components/tasks/TaskBits';
import { cn, formatDate } from '../utils/helpers';

interface CalItem {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  kind: 'task' | 'milestone' | 'submission';
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  status?: any;
  onClick: () => void;
}

const CalendarPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { tasks, projects, reports, users } = useApp();
  const navigate = useNavigate();

  const [view, setView] = useState('month');
  const [cursor, setCursor] = useState(new Date());

  if (!currentUser) return null;

  const visibleTaskList = visibleTasks(currentUser, tasks);
  const visibleProjectList = visibleProjects(currentUser, projects);
  const visibleReportList = currentUser.role === 'ceo'
    ? reports.filter(r => !r.isDraft)
    : currentUser.role === 'team_lead'
      ? reports.filter(r => !r.isDraft && users.find(u => u.id === r.employeeId)?.department === currentUser.department)
      : reports.filter(r => !r.isDraft && r.employeeId === currentUser.id);

  // Hours logged per day, summed from submitted (non-draft) reports
  const hoursByDate: Record<string, number> = {};
  visibleReportList.forEach(r => {
    hoursByDate[r.date] = (hoursByDate[r.date] || 0) + (Number(r.hoursSpent) || 0);
  });
  const fmtHours = (h: number) => String(Math.round(h * 10) / 10);

  const items: CalItem[] = useMemo(() => {
    const list: CalItem[] = [];
    visibleTaskList.forEach(t => list.push({
      id: `t-${t.id}`, date: t.deadline, title: t.title, kind: 'task',
      priority: t.priority, status: t.status,
      onClick: () => navigate(`/tasks/${t.id}`),
    }));
    visibleProjectList.forEach(p => p.milestones.forEach(m => list.push({
      id: `m-${m.id}`, date: m.deadline, title: `${p.title}: ${m.title}`, kind: 'milestone',
      onClick: () => navigate(`/projects/${p.id}`),
    })));
    visibleReportList.forEach(r => list.push({
      id: `s-${r.id}`, date: r.date, title: `Report by ${users.find(u => u.id === r.employeeId)?.name.split(' ')[0] || 'you'} · ${fmtHours(Number(r.hoursSpent) || 0)}h`, kind: 'submission',
      onClick: () => navigate(currentUser.role === 'employee' ? '/submissions' : '/reviews'),
    }));
    return list;
  }, [visibleTaskList, visibleProjectList, visibleReportList, users, navigate, currentUser]);

  // Month grid
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = new Date().toISOString().split('T')[0];

  const cellDate = (i: number): string | null => {
    const day = i - startOffset + 1;
    if (day < 1 || day > daysInMonth) return null;
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  const itemsFor = (dateStr: string) => items.filter(i => i.date === dateStr);

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthHours = Object.entries(hoursByDate)
    .filter(([date]) => date.startsWith(monthPrefix))
    .reduce((sum, [, h]) => sum + h, 0);
  const weekHours = (days: { ds: string }[]) => days.reduce((sum: number, d) => sum + (hoursByDate[d.ds] || 0), 0);

  // Agenda list
  const agenda = [...items].filter(i => i.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date));

  // Week view items
  const weekItems = () => {
    const start = new Date(cursor); start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start); d.setDate(d.getDate() + i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { date: d, ds, items: itemsFor(ds) };
    });
  };

  const dotFor = (item: CalItem) =>
    item.kind === 'task'
      ? item.priority === 'urgent' ? 'bg-red-500' : item.priority === 'high' ? 'bg-orange-400' : 'bg-indigo-400'
      : item.kind === 'milestone' ? 'bg-violet-500' : 'bg-emerald-500';

  const tabs = [
    { id: 'month', label: 'Monthly', icon: <CalendarDays size={14} /> },
    { id: 'week', label: 'Weekly', icon: <CalendarRange size={14} /> },
    { id: 'agenda', label: 'Agenda', icon: <LayoutList size={14} /> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Calendar</h1>
        <p className="text-sm text-slate-500 mt-1">
          {currentUser.role === 'ceo'
            ? 'Every deadline, milestone, submission and hours logged across the company.'
            : 'Your deadlines plus milestones from projects you can access, with hours logged per day.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={tabs} activeTab={view} onChange={setView} />
        {view !== 'agenda' && (
          <div className="flex items-center gap-2">
            <button onClick={() => setCursor(new Date(year, month - 1, 1))} className="p-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-50"><ChevronLeft size={15} /></button>
            <span className="text-sm font-semibold text-slate-800 min-w-40 text-center">
              {view === 'week'
                ? `Week of ${weekItems()[0].date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                : cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
            </span>
            <button onClick={() => setCursor(new Date(year, month + 1, 1))} className="p-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-50"><ChevronRight size={15} /></button>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-500" /> Urgent task deadline</span>
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-indigo-400" /> Task deadline</span>
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-violet-500" /> Project milestone</span>
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Report submitted</span>
        <span className="flex items-center gap-1.5"><span className="px-1.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 font-semibold text-[10px]">6h</span> Hours logged (from submitted reports)</span>
        {view === 'month' && (
          <span className="ml-auto text-slate-600 font-medium">
            {fmtHours(monthHours)}h logged in {cursor.toLocaleDateString('en-IN', { month: 'long' })}
          </span>
        )}
        {view === 'week' && (
          <span className="ml-auto text-slate-600 font-medium">{fmtHours(weekHours(weekItems()))}h logged this week</span>
        )}
      </div>

      {/* Month view */}
      {view === 'month' && (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-100">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
              <div key={d} className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wide text-center">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {Array.from({ length: Math.ceil((startOffset + daysInMonth) / 7) * 7 }, (_, i) => {
              const ds = cellDate(i);
              if (!ds) return <div key={i} className="min-h-24 border-b border-r border-slate-50 bg-slate-50/40" />;
              const dayItems = itemsFor(ds);
              const isToday = ds === todayStr;
              const isPast = ds < todayStr;
              return (
                <div key={i} className={cn('min-h-24 border-b border-r border-slate-50 p-1.5', isPast && 'bg-slate-50/60')}>
                  <div className="flex items-center justify-between gap-1">
                    <div className={cn('w-6 h-6 flex items-center justify-center rounded-full text-xs font-medium',
                      isToday ? 'bg-indigo-600 text-white' : 'text-slate-500')}>{parseInt(ds.slice(-2))}</div>
                    {(hoursByDate[ds] || 0) > 0 && (
                      <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded-full" title={`${fmtHours(hoursByDate[ds])} hours logged`}>
                        {fmtHours(hoursByDate[ds])}h
                      </span>
                    )}
                  </div>
                  <div className="mt-1 space-y-1">
                    {dayItems.slice(0, 3).map(item => (
                      <button key={item.id} onClick={item.onClick} className="w-full text-left px-1.5 py-0.5 rounded text-[11px] truncate hover:bg-slate-100 transition-colors flex items-center gap-1.5">
                        <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', dotFor(item))} />
                        <span className="truncate text-slate-600">{item.title}</span>
                      </button>
                    ))}
                    {dayItems.length > 3 && <p className="text-[10px] text-slate-400 pl-1.5">+{dayItems.length - 3} more</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Week view */}
      {view === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {weekItems().map(({ date, ds, items: dayItems }) => (
            <Card key={ds}>
              <CardHeader className={cn('text-sm font-semibold flex items-center justify-between', ds === todayStr ? 'text-indigo-600' : 'text-slate-700')}>
                <span>{date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</span>
                {(hoursByDate[ds] || 0) > 0 && (
                  <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{fmtHours(hoursByDate[ds])}h</span>
                )}
              </CardHeader>
              <div className="px-4 py-3 space-y-2 min-h-24">
                {dayItems.length === 0 && <p className="text-xs text-slate-400">Nothing scheduled.</p>}
                {dayItems.map(item => (
                  <button key={item.id} onClick={item.onClick} className="w-full text-left border border-slate-100 rounded-lg px-2.5 py-2 hover:border-indigo-200 hover:bg-slate-50 transition-all">
                    <p className="text-xs font-medium text-slate-700 truncate flex items-center gap-1.5">
                      <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', dotFor(item))} />
                      {item.title}
                    </p>
                  </button>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Agenda view */}
      {view === 'agenda' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><CalendarCheck size={16} /> Upcoming agenda</h2></CardHeader>
          <div className="divide-y divide-slate-50">
            {agenda.length === 0 && <p className="text-sm text-slate-400 px-5 py-8 text-center">No upcoming deadlines or milestones.</p>}
            {agenda.map(item => (
              <div key={item.id} onClick={item.onClick} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className={cn('w-2 h-2 rounded-full flex-shrink-0', dotFor(item))} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{item.title}</p>
                    <p className="text-xs text-slate-400 capitalize">{item.kind}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  {item.kind === 'task' && item.priority && <PriorityBadge priority={item.priority} />}
                  <span className="text-xs text-slate-500 whitespace-nowrap">{formatDate(item.date)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

export default CalendarPage;
