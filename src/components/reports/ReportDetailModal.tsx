import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2, RotateCcw, MessageSquarePlus, ExternalLink,
  Image as ImageIcon, FileText, Link2, AlertTriangle, Clock, Send, ShieldOff
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/Avatar';
import { ReviewStatusBadge } from '../tasks/TaskBits';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { canReviewReport } from '../../utils/permissions';
import { cn, formatDate, formatDateTime } from '../../utils/helpers';
import type { DailyReport } from '../../types';

interface ReportDetailModalProps {
  report: DailyReport | null;
  onClose: () => void;
  /** Present when the viewer is the author: opens the report for editing and resubmission. */
  onResubmit?: (report: DailyReport) => void;
}

export const ReportDetailModal: React.FC<ReportDetailModalProps> = ({ report, onClose, onResubmit }) => {
  const { users, tasks, reviewReport, deleteReport } = useApp();
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { setFeedbackDraft(report?.feedback || ''); setConfirmingDelete(false); }, [report?.id]);

  if (!report || !currentUser) return null;

  const employee = users.find(u => u.id === report.employeeId);
  const reviewer = canReviewReport(currentUser, report, users);
  const linkedTasks = report.taskIds.map(id => tasks.find(t => t.id === id)).filter(Boolean);
  // The author can only send a report back when it is theirs to change: a draft, or one
  // that came back with changes requested. Once it is waiting or approved it is locked.
  const canResubmit = !!onResubmit && report.employeeId === currentUser.id
    && (report.status === 'changes_requested' || report.isDraft);

  const review = async (status: 'approved' | 'changes_requested') => {
    await reviewReport(report.id, { status, feedback: feedbackDraft || undefined });
    onClose();
  };

  const remove = async () => {
    setDeleting(true);
    try { await deleteReport(report.id); } catch { /* the modal closes either way */ }
    setDeleting(false);
    onClose();
  };

  return (
    <Modal open={!!report} onClose={onClose} title="Daily Work Report" size="xl"
      footer={
        confirmingDelete ? (
          <>
            <span className="mr-auto text-sm text-red-700">Delete this report for good? The feedback and evidence go with it.</span>
            <Button variant="secondary" onClick={() => setConfirmingDelete(false)}>Keep it</Button>
            <Button variant="danger" onClick={remove} loading={deleting}>Delete report</Button>
          </>
        ) : (
        <>
          {currentUser.role === 'ceo' && (
            <button onClick={() => setConfirmingDelete(true)} className="mr-auto text-xs font-medium text-red-600 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition-colors">
              Delete report
            </button>
          )}
          {canResubmit && (
            <Button icon={<Send size={14} />} onClick={() => onResubmit!(report)}>
              {report.isDraft ? 'Finish and Submit' : 'Update and Resubmit'}
            </Button>
          )}
          {reviewer ? (
            <>
              <Button variant="secondary" icon={<RotateCcw size={14} />} onClick={() => review('changes_requested')}>Request Changes</Button>
              {currentUser.role === 'ceo' ? (
                <Button icon={<CheckCircle2 size={14} />} onClick={() => review('approved')}>Approve</Button>
              ) : (
                <span className="text-xs text-slate-400 max-w-52 self-center">Only a cofounder can approve. Request changes or leave feedback.</span>
              )}
            </>
          ) : (
            !canResubmit && <Button variant="secondary" onClick={onClose}>Close</Button>
          )}
        </>
        )
      }
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Avatar initials={employee?.avatar || '?'} size="lg" name={employee?.name} />
            <div>
              <p className="font-semibold text-slate-900">{employee?.name}</p>
              <p className="text-sm text-slate-500">{employee?.designation} · {employee?.department}</p>
              <p className="text-xs text-slate-400 mt-0.5">Submitted {formatDateTime(report.submittedAt)}</p>
            </div>
          </div>
          <div className="text-right">
            <ReviewStatusBadge status={report.status} />
            <p className="text-xs text-slate-400 mt-1">Report date: {formatDate(report.date)}</p>
            {report.resubmittedAt && (
              <p className="text-xs text-indigo-500 mt-0.5">Resubmitted {formatDateTime(report.resubmittedAt)}</p>
            )}
            {report.isDraft && <p className="text-xs text-slate-400">Draft — not yet submitted</p>}
          </div>
        </div>

        {/* Sections */}
        <div className="grid grid-cols-1 gap-4">
          <Section title="Worked on today">{report.workedOn}</Section>
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1.5">Linked tasks</h4>
            <div className="flex flex-wrap gap-2">
              {linkedTasks.length === 0 && <span className="text-sm text-slate-400">No tasks linked.</span>}
              {linkedTasks.map(t => (
                <button key={t!.id} onClick={() => { onClose(); navigate(`/tasks/${t!.id}`); }} className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-medium hover:bg-indigo-100 transition-colors">
                  {t!.title.length > 36 ? t!.title.slice(0, 36) + '…' : t!.title}
                  <ExternalLink size={11} />
                </button>
              ))}
            </div>
          </div>
          <Section title="Accomplishments">{report.accomplishments}</Section>
          <div className="grid grid-cols-2 gap-4">
            <Section title="Still pending">{report.pending || '—'}</Section>
            <Section title="Plan for tomorrow">{report.tomorrowPlan}</Section>
          </div>

          {/* Blockers */}
          <div className={cn('rounded-xl border px-4 py-3', report.hasBlocker ? 'border-red-100 bg-red-50/60' : 'border-slate-100 bg-slate-50')}>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1 flex items-center gap-1.5">
              <AlertTriangle size={12} /> Blockers
            </p>
            {report.hasBlocker ? (
              <p className="text-sm text-red-700">{report.blockerDescription}</p>
            ) : (
              <p className="text-sm text-slate-500">No blockers reported.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1 flex items-center gap-1.5"><Clock size={12} /> Hours spent</p>
              <p className="text-lg font-bold text-slate-800">{report.hoursSpent}h</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Logged for activity tracking only — not a productivity measure.</p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1 flex items-center gap-1.5"><Send size={12} /> Evidence</p>
              <p className="text-lg font-bold text-slate-800">{report.evidences.length} item{report.evidences.length === 1 ? '' : 's'}</p>
            </div>
          </div>

          {/* Evidence gallery */}
          {report.evidences.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Work evidence</h4>
              <div className="grid grid-cols-2 gap-3">
                {report.evidences.map(ev => (
                  <div key={ev.id} className="border border-slate-200 rounded-xl p-3">
                    {ev.previewUrl ? (
                      <img src={ev.previewUrl} alt={ev.name} className="w-full h-32 object-cover rounded-lg mb-2 border border-slate-100" />
                    ) : (
                      <div className="w-full h-12 rounded-lg bg-slate-50 flex items-center justify-center gap-2 mb-2">
                        {ev.type === 'document' ? <FileText size={16} className="text-orange-500" /> :
                         ev.type === 'screenshot' ? <ImageIcon size={16} className="text-sky-500" /> :
                         <Link2 size={16} className="text-indigo-500" />}
                        <span className="text-xs text-slate-500 capitalize">{ev.type}</span>
                      </div>
                    )}
                    <p className="text-sm font-medium text-slate-800 truncate">{ev.name}</p>
                    {ev.description && <p className="text-xs text-slate-400">{ev.description}</p>}
                    {ev.url && (
                      <a href={ev.url} target="_blank" rel="noreferrer" className="text-xs text-indigo-500 hover:underline flex items-center gap-1 mt-1 truncate">
                        <Link2 size={11} /> {ev.url}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.additionalComments && <Section title="Additional comments">{report.additionalComments}</Section>}

          {/* Feedback */}
          {reviewer && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                <MessageSquarePlus size={12} /> Feedback to employee
              </h4>
              <textarea
                value={feedbackDraft}
                onChange={e => setFeedbackDraft(e.target.value)}
                rows={2}
                placeholder="Add feedback the employee will receive as a realtime notification..."
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}
          {!reviewer && report.feedback && (
            <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 px-4 py-3">
              <p className="text-xs font-semibold text-indigo-500 uppercase tracking-wide mb-1">Manager feedback</p>
              <p className="text-sm text-slate-700">{report.feedback}</p>
              <p className="text-xs text-slate-400 mt-1">— {users.find(u => u.id === report.reviewedBy)?.name}</p>
            </div>
          )}
          {!reviewer && (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <ShieldOff size={12} /> Only your manager or the CEO can review this report.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div>
    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">{title}</h4>
    <p className="text-sm text-slate-700 whitespace-pre-line">{children}</p>
  </div>
);

export default ReportDetailModal;
