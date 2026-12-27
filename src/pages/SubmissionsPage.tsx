import React, { useState } from 'react';
import { Send, FileText, MessageSquare, CheckCircle2, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ReviewStatusBadge } from '../components/tasks/TaskBits';
import DailyReportModal from '../components/reports/DailyReportModal';
import ReportDetailModal from '../components/reports/ReportDetailModal';
import { formatDate, timeAgo } from '../utils/helpers';
import { cn } from '../utils/helpers';
import type { DailyReport } from '../types';

const SubmissionsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { reports, tasks } = useApp();
  const [submitOpen, setSubmitOpen] = useState(false);
  const [detail, setDetail] = useState<DailyReport | null>(null);
  const [editing, setEditing] = useState<DailyReport | null>(null);

  if (!currentUser) return null;

  const mine = reports
    .filter(r => r.employeeId === currentUser.id)
    .sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt));

  const drafts = mine.filter(r => r.isDraft);
  const submitted = mine.filter(r => !r.isDraft);
  const approvedCount = submitted.filter(r => r.status === 'approved').length;
  const changesNeeded = submitted.filter(r => r.status === 'changes_requested');
  const changesCount = changesNeeded.length;
  const todayStr = new Date().toISOString().split('T')[0];
  const submittedToday = submitted.some(r => r.date === todayStr);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Daily Updates</h1>
          <p className="text-sm text-slate-500 mt-1">
            Everything you have submitted: send today's update, resume drafts, and read your manager's feedback.
          </p>
        </div>
        {submittedToday ? (
          <span className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-lg text-sm font-medium">
            <CheckCircle2 size={15} /> Today's update submitted
          </span>
        ) : (
          <button onClick={() => setSubmitOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <Send size={15} /> Submit Today's Update
          </button>
        )}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total submitted', value: submitted.length },
          { label: 'Approved', value: approvedCount },
          { label: 'Changes requested', value: changesCount },
          { label: 'Drafts', value: drafts.length },
        ].map(s => (
          <Card key={s.label}><div className="p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wide">{s.label}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{s.value}</p>
          </div></Card>
        ))}
      </div>

      {/* Feedback needing attention */}
      {changesNeeded.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4">
          <p className="text-sm font-semibold text-amber-800">Action needed</p>
          <p className="text-sm text-amber-700 mt-0.5">
            {changesNeeded.length === 1 ? 'One report came back with changes requested.' : `${changesNeeded.length} reports came back with changes requested.`} Update it and submit it for review again.
          </p>
          <div className="mt-3 space-y-2">
            {changesNeeded.map(r => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 bg-white border border-amber-200 rounded-lg px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800">{formatDate(r.date)}</p>
                  {r.feedback && <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{r.feedback}</p>}
                </div>
                <button onClick={() => setEditing(r)} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 transition-colors">
                  <RefreshCw size={12} /> Update &amp; resubmit
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Drafts */}
      {drafts.length > 0 && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Drafts</h2></CardHeader>
          <div className="divide-y divide-slate-50">
            {drafts.map(r => (
              <div key={r.id} onClick={() => setEditing(r)} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                <p className="text-sm text-slate-700">{formatDate(r.date)} draft — {r.workedOn.slice(0, 60) || 'empty'}</p>
                <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full">Resume</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* History */}
      <Card>
        <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><FileText size={16} /> Submission History</h2></CardHeader>
        <div className="divide-y divide-slate-50">
          {submitted.length === 0 && (
            <EmptyState title="No submissions yet" description="Your daily work reports will be listed here after you submit them." />
          )}
          {submitted.map(r => (
            <div key={r.id} onClick={() => setDetail(r)} className="px-5 py-4 hover:bg-slate-50 cursor-pointer transition-colors">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{formatDate(r.date)}</p>
                    <span className="text-xs text-slate-400">submitted {timeAgo(r.submittedAt)}</span>
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5 line-clamp-1">{r.accomplishments}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {r.taskIds.length} linked task{r.taskIds.length === 1 ? '' : 's'} · {r.evidences.length} evidence · {r.hoursSpent}h
                    {tasks.find(t => t.id === r.taskIds[0]) ? ` · ${tasks.find(t => t.id === r.taskIds[0])!.title.slice(0, 30)}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                  <ReviewStatusBadge status={r.status} />
                  {r.status === 'changes_requested' && (
                    <button
                      onClick={e => { e.stopPropagation(); setEditing(r); }}
                      className="flex items-center gap-1 px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-[11px] font-medium hover:bg-indigo-700 transition-colors"
                    >
                      <RefreshCw size={11} /> Resubmit
                    </button>
                  )}
                </div>
              </div>
              {r.feedback && (
                <div className={cn('mt-2 rounded-lg px-3 py-2 text-sm flex items-start gap-2',
                  r.status === 'changes_requested' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700')}>
                  <MessageSquare size={14} className="mt-0.5 flex-shrink-0" />
                  <span><strong>Manager feedback:</strong> {r.feedback}</span>
                </div>
              )}
            </div>
          ))}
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

export default SubmissionsPage;
