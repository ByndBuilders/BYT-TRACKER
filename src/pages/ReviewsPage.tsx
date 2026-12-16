import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, Search, ArrowUpDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleReports } from '../utils/permissions';
import { Card } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { ReportDetailModal } from '../components/reports/ReportDetailModal';
import { formatDate, formatDateTime } from '../utils/helpers';
import type { DailyReport, ReviewStatus } from '../types';

const ReviewsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { reports, users, tasks } = useApp();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<DailyReport | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewStatus>('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [sortAsc, setSortAsc] = useState(false);

  if (!currentUser) return null;

  const scoped = useMemo(
    () => visibleReports(currentUser, reports, users).filter(r => !r.isDraft),
    [reports, users, currentUser]
  );

  const rows = useMemo(() => {
    let list = scoped.filter(r => {
      const emp = users.find(u => u.id === r.employeeId);
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (deptFilter !== 'all' && emp?.department !== deptFilter) return false;
      if (search) {
        const empName = emp?.name.toLowerCase() || '';
        const hay = `${empName} ${r.workedOn} ${r.accomplishments}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    });
    list = [...list].sort((a, b) => {
      const cmp = +new Date(a.submittedAt) - +new Date(b.submittedAt);
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [scoped, statusFilter, deptFilter, search, sortAsc, users]);

  const pendingCount = scoped.filter(r => r.status === 'pending').length;
  const departments = Array.from(new Set(scoped.map(r => users.find(u => u.id === r.employeeId)?.department).filter(Boolean))) as string[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Work Reviews</h1>
        <p className="text-sm text-slate-500 mt-1">
          {currentUser.role === 'ceo'
            ? 'Review, approve and give feedback on every employee\'s daily work submissions.'
            : `Review daily work submissions from the ${currentUser.department} team.`}
          {' '}{pendingCount} pending review{pendingCount === 1 ? '' : 's'}.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52 max-w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search employee or content..."
            className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as any)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
          <option value="all">All review statuses</option>
          <option value="pending">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="changes_requested">Changes Requested</option>
        </select>
        {currentUser.role === 'ceo' && (
          <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
            <option value="all">All departments</option>
            {departments.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        )}
        <button onClick={() => setSortAsc(v => !v)} className="flex items-center gap-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg px-3 py-2 bg-white hover:bg-slate-50">
          <ArrowUpDown size={13} /> {sortAsc ? 'Oldest first' : 'Newest first'}
        </button>
      </div>

      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<ClipboardCheck size={40} />} title="No submissions to review" description="Daily work reports awaiting your review will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 uppercase tracking-wide border-b border-slate-100">
                  <th className="px-5 py-3 font-medium">Employee</th>
                  <th className="px-3 py-3 font-medium">Department</th>
                  <th className="px-3 py-3 font-medium">Date</th>
                  <th className="px-3 py-3 font-medium">Tasks worked on</th>
                  <th className="px-3 py-3 font-medium max-w-56">Accomplishments</th>
                  <th className="px-3 py-3 font-medium">Evidence</th>
                  <th className="px-3 py-3 font-medium">Submitted</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const emp = users.find(u => u.id === r.employeeId);
                  return (
                    <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar initials={emp?.avatar || '?'} size="xs" name={emp?.name} />
                          <span className="font-medium text-slate-800">{emp?.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{emp?.department}</td>
                      <td className="px-3 py-3 text-slate-600">{formatDate(r.date)}</td>
                      <td className="px-3 py-3 text-slate-600">
                        {r.taskIds.length === 0 ? '—' : r.taskIds.map(id => tasks.find(t => t.id === id)?.title.split(' ').slice(0, 3).join(' ') || '—').join(', ')}
                      </td>
                      <td className="px-3 py-3 max-w-56">
                        <p className="text-slate-700 truncate">{r.accomplishments}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{r.evidences.length}</td>
                      <td className="px-3 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(r.submittedAt)}</td>
                      <td className="px-3 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.status === 'approved' ? 'bg-emerald-50 text-emerald-700' :
                          r.status === 'changes_requested' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {r.status === 'approved' ? 'Approved' : r.status === 'changes_requested' ? 'Changes requested' : 'Pending'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => setDetail(r)} className="px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 transition-colors">Review</button>
                          <button onClick={() => navigate(`/employees/${r.employeeId}`)} className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors">History</button>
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

      <ReportDetailModal report={detail} onClose={() => setDetail(null)} />
    </div>
  );
};

export default ReviewsPage;
