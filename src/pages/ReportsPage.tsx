import React, { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Send, FileText, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleReports } from '../utils/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { ReviewStatusBadge } from '../components/tasks/TaskBits';
import DailyReportModal from '../components/reports/DailyReportModal';
import ReportDetailModal from '../components/reports/ReportDetailModal';
import { formatDate, timeAgo, cn } from '../utils/helpers';
import type { DailyReport } from '../types';

const ReportsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { reports, users } = useApp();
  const [submitOpen, setSubmitOpen] = useState(false);
  const [detail, setDetail] = useState<DailyReport | null>(null);
  const [editing, setEditing] = useState<DailyReport | null>(null);

  const visible = useMemo(
    () => (currentUser ? visibleReports(currentUser, reports, users) : [])
      .filter(r => !r.isDraft)
      .sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt)),
    [reports, users, currentUser]
  );

  const todayStr = new Date().toISOString().split('T')[0];
  const submittedToday = visible.some(r => r.date === todayStr && r.employeeId === currentUser?.id);

  if (!currentUser) return null;

  // Employees get one screen for their own updates: /submissions (see SubmissionsPage).
  if (currentUser.role === 'employee') return <Navigate to="/submissions" replace />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Updates</h1>
          <p className="text-sm text-slate-500 mt-1">
            {currentUser.role === 'ceo'
              ? 'Every daily update across the organization.'
              : `Daily updates from the ${currentUser.department} team.`}
            {' '}This is the team feed — approve or request changes from Work Reviews.
          </p>
        </div>
        {!submittedToday ? (
          <button onClick={() => setSubmitOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <Send size={15} /> Submit Today's Work
          </button>
        ) : (
          <span className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-lg text-sm font-medium">
            <CheckCircle2 size={15} /> Today's report submitted
          </span>
        )}
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><FileText size={16} /> Recent submissions</h2>
          <span className="text-xs text-slate-400">{visible.length} total</span>
        </CardHeader>
        <div className="divide-y divide-slate-50">
          {visible.length === 0 && (
            <EmptyState title="No submissions yet" description="Daily work reports will appear here once submitted." action={
              <button onClick={() => setSubmitOpen(true)} className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700">Submit a report</button>
            } />
          )}
          {visible.map(r => {
            const emp = users.find(u => u.id === r.employeeId);
            const mine = r.employeeId === currentUser.id;
            return (
              <div
                key={r.id}
                onClick={() => setDetail(r)}
                className="flex items-start gap-3 px-5 py-4 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                <Avatar initials={emp?.avatar || '?'} size="md" name={emp?.name} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-slate-900">{mine ? 'You' : emp?.name}</p>
                    <span className="text-xs text-slate-400">{emp?.department}</span>
                    <span className="text-xs text-slate-400">· {formatDate(r.date)}</span>
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5 line-clamp-2">{r.workedOn}</p>
                  <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
                    <span>{r.evidences.length} evidence</span>
                    <span>· {r.hoursSpent}h</span>
                    {r.hasBlocker && <span className="text-red-500 font-medium">· blocker reported</span>}
                    <span className="ml-auto">{timeAgo(r.submittedAt)}</span>
                  </div>
                </div>
                <ReviewStatusBadge status={r.status} />
              </div>
            );
          })}
        </div>
      </Card>

      <DailyReportModal open={submitOpen} onClose={() => setSubmitOpen(false)} />
      <DailyReportModal open={!!editing} editing={editing} onClose={() => setEditing(null)} />
      <ReportDetailModal
        report={detail}
        onClose={() => setDetail(null)}
        onResubmit={r => { setDetail(null); setEditing(r); }}
      />
    </div>
  );
};

export default ReportsPage;
