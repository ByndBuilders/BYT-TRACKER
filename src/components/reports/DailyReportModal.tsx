import React, { useState, useRef, useEffect } from 'react';
import {
  UploadCloud, X, Link2, Github, FileText, Image as ImageIcon,
  Video, Figma, HardDrive, File as FileIcon, CheckCircle2, AlertCircle
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Textarea, Input } from '../ui/Input';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { reportableTasks } from '../../utils/permissions';
import { useToast } from '../ui/Toast';
import { cn, generateId } from '../../utils/helpers';
import type { Evidence, DailyReport } from '../../types';

const linkKinds = [
  { value: 'github', label: 'GitHub repository', icon: <Github size={14} /> },
  { value: 'figma', label: 'Figma design', icon: <Figma size={14} /> },
  { value: 'gdrive', label: 'Google Drive', icon: <HardDrive size={14} /> },
  { value: 'video', label: 'Video / demo', icon: <Video size={14} /> },
  { value: 'link', label: 'Other website', icon: <Link2 size={14} /> },
];

export const DailyReportModal: React.FC<{ open: boolean; onClose: () => void; editing?: DailyReport | null }> = ({ open, onClose, editing }) => {
  const { currentUser } = useAuth();
  const { tasks, projects, submitReport, resubmitReport } = useApp();
  const { toast } = useToast();

  const [workedOn, setWorkedOn] = useState('');
  const [taskIds, setTaskIds] = useState<string[]>([]);
  const [accomplishments, setAccomplishments] = useState('');
  const [pending, setPending] = useState('');
  const [tomorrowPlan, setTomorrowPlan] = useState('');
  const [hasBlocker, setHasBlocker] = useState<'no' | 'yes'>('no');
  const [blockerDescription, setBlockerDescription] = useState('');
  const [hoursSpent, setHoursSpent] = useState('8');
  const [additionalComments, setAdditionalComments] = useState('');
  const [evidences, setEvidences] = useState<Evidence[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // link attachment draft state
  const [linkUrl, setLinkUrl] = useState('');
  const [linkKind, setLinkKind] = useState('github');
  const [linkDesc, setLinkDesc] = useState('');

  // file drop state
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setErrors({}); setSuccess(null); setLinkUrl(''); setLinkKind('github'); setLinkDesc('');
    if (editing) {
      // Editing an existing report: a draft being finished, or one sent back with
      // changes requested. Everything is prefilled so they change only what was asked.
      setWorkedOn(editing.workedOn || '');
      setTaskIds(editing.taskIds || []);
      setAccomplishments(editing.accomplishments || '');
      setPending(editing.pending || '');
      setTomorrowPlan(editing.tomorrowPlan || '');
      setHasBlocker(editing.hasBlocker ? 'yes' : 'no');
      setBlockerDescription(editing.blockerDescription || '');
      setHoursSpent(String(editing.hoursSpent ?? 8));
      setAdditionalComments(editing.additionalComments || '');
      setEvidences(editing.evidences || []);
      return;
    }
    setWorkedOn(''); setTaskIds([]); setAccomplishments(''); setPending('');
    setTomorrowPlan(''); setHasBlocker('no'); setBlockerDescription('');
    setHoursSpent('8'); setAdditionalComments(''); setEvidences([]);
  }, [open, editing?.id]);

  if (!currentUser) return null;

  const reportable = reportableTasks(currentUser, tasks, projects);
  const myTasks = reportable.filter(t => t.assigneeIds.includes(currentUser.id));
  const projectTasks = reportable.filter(t => !t.assigneeIds.includes(currentUser.id));
  const projectName = (projectId?: string) => (projectId ? projects.find(p => p.id === projectId)?.title : undefined);
  const todayStr = new Date().toISOString().split('T')[0];

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!workedOn.trim()) errs.workedOn = 'Please describe what you worked on today.';
    if (!accomplishments.trim()) errs.accomplishments = 'Please describe your accomplishments.';
    if (!tomorrowPlan.trim()) errs.tomorrowPlan = 'Please describe your plan for tomorrow.';
    if (hasBlocker === 'yes' && !blockerDescription.trim()) errs.blocker = 'Please describe the blocker.';
    const hrs = parseFloat(hoursSpent);
    if (isNaN(hrs) || hrs <= 0 || hrs > 24) errs.hours = 'Enter valid hours between 0 and 24.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const saveReport = async (asDraft: boolean) => {
    if (!asDraft && !validate()) return;
    setSaving(true);
    setFormError('');
    const payload = {
      workedOn: workedOn.trim(),
      taskIds,
      accomplishments: accomplishments.trim(),
      pending: pending.trim(),
      tomorrowPlan: tomorrowPlan.trim(),
      hasBlocker: hasBlocker === 'yes',
      blockerDescription: hasBlocker === 'yes' ? blockerDescription.trim() : undefined,
      hoursSpent: parseFloat(hoursSpent) || 0,
      evidences,
      additionalComments: additionalComments.trim() || undefined,
      isDraft: asDraft,
      date: editing ? editing.date : todayStr,
    };
    if (editing) {
      // Send it back for review. The server answers with a real reason when it refuses
      // (already approved, already waiting), so that message is shown rather than a guess.
      try {
        const saved = await resubmitReport(editing.id, payload);
        setSaving(false);
        if (!saved) throw new Error('The report could not be sent back for review.');
        setSuccess(editing.isDraft ? 'Draft submitted. It is waiting for review.' : 'Sent back for review. Your cofounder will see the updated report.');
        setTimeout(() => onClose(), 1200);
        return;
      } catch (err: any) {
        setSaving(false);
        setFormError(err?.message || 'The report could not be sent back for review.');
        return;
      }
    }
    const saved = await submitReport(payload);
    setSaving(false);
    if (!saved) {
      toast('Report not saved', 'The server rejected the submission. Double-check the required fields.', 'notification');
      return;
    }
    setSuccess(asDraft ? 'Draft saved. You can resume it from Daily Updates.' : 'Daily report submitted successfully!');
    setTimeout(() => onClose(), 1200);
  };

  // ── Evidence handlers ────────────────────────────────────────────────────
  const addFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach(file => {
      const isImage = file.type.startsWith('image/');
      const reader = new FileReader();
      const ev: Evidence = {
        id: generateId(),
        type: isImage ? 'screenshot' : file.type === 'application/pdf' ? 'document' : 'other',
        name: file.name,
        url: '',
        description: `${(file.size / 1024).toFixed(0)} KB`,
        previewUrl: '',
      };
      if (isImage) {
        reader.onload = () => {
          ev.previewUrl = reader.result as string;
          setEvidences(prev => [...prev, ev]);
        };
        reader.readAsDataURL(file);
      } else {
        setEvidences(prev => [...prev, ev]);
      }
    });
  };

  const addLink = () => {
    if (!linkUrl.trim()) return;
    const kind = linkKinds.find(k => k.value === linkKind)!;
    setEvidences(prev => [...prev, {
      id: generateId(),
      type: linkKind as Evidence['type'],
      name: linkUrl.replace(/^https?:\/\//, '').slice(0, 40),
      url: linkUrl.trim(),
      description: linkDesc.trim() || kind.label,
    }]);
    setLinkUrl(''); setLinkDesc('');
  };

  const evidenceIcon = (ev: Evidence) => {
    switch (ev.type) {
      case 'screenshot': return <ImageIcon size={14} className="text-sky-500" />;
      case 'document': return <FileText size={14} className="text-orange-500" />;
      case 'github': return <Github size={14} className="text-slate-700" />;
      case 'figma': return <Figma size={14} className="text-violet-500" />;
      case 'gdrive': return <HardDrive size={14} className="text-emerald-500" />;
      case 'video': return <Video size={14} className="text-red-500" />;
      default: return <Link2 size={14} className="text-indigo-500" />;
    }
  };

  return (
    <Modal open={open} onClose={onClose}
      title={editing ? (editing.isDraft ? 'Finish Your Draft' : 'Update and Resubmit') : 'Submit Daily Work Update'} size="xl"
      footer={
        editing ? (
          <>
            <span className="mr-auto text-xs text-slate-400">
              {editing.isDraft ? 'Submitting sends this report to your manager for review.' : 'Your cofounder will see this as resubmitted and can review it again.'}
            </span>
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={() => saveReport(false)} loading={saving} icon={<CheckCircle2 size={14} />}>
              {editing.isDraft ? 'Submit for Review' : 'Submit Changes for Review'}
            </Button>
          </>
        ) : (
          <>
            <span className="mr-auto text-xs text-slate-400">Prototype note: files stay in your browser only and are not uploaded anywhere.</span>
            <Button variant="secondary" onClick={() => saveReport(true)} loading={saving}>Save as Draft</Button>
            <Button onClick={() => saveReport(false)} loading={saving} icon={<CheckCircle2 size={14} />}>Submit Daily Update</Button>
          </>
        )
      }
    >
      {editing && !editing.isDraft && editing.status === 'changes_requested' && editing.feedback && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3">
          <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide">Changes your cofounder asked for</p>
          <p className="text-sm text-amber-800 mt-1 whitespace-pre-line">{editing.feedback}</p>
        </div>
      )}
      {formError && (
        <div className="mb-4 flex items-start gap-2 px-3.5 py-2.5 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
          <AlertCircle size={15} className="mt-0.5 flex-shrink-0" /> <span>{formError}</span>
        </div>
      )}
      {success && (
        <div className="mb-4 flex items-center gap-2 px-3.5 py-2.5 bg-emerald-50 border border-emerald-100 rounded-lg text-sm text-emerald-700 animate-fade-in">
          <CheckCircle2 size={16} /> {success}
        </div>
      )}

      <div className="space-y-5">
        <Textarea
          label="1. What did you work on today? *"
          placeholder="Describe the work you did today..."
          rows={3}
          value={workedOn}
          onChange={e => setWorkedOn(e.target.value)}
          error={errors.workedOn}
        />

        {/* Task selector */}
        <div>
          <label className="text-sm font-medium text-slate-700">2. Which tasks did you work on?</label>
          <p className="text-xs text-slate-400 mb-2">Your assigned tasks, plus tasks in projects you are part of.</p>
          <div className="border border-slate-200 rounded-lg p-2">
            {reportable.length === 0 && <p className="text-sm text-slate-400 px-2 py-1">No tasks to link yet — assigned tasks and tasks in your projects show up here.</p>}
            {myTasks.length > 0 && (
              <>
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide px-1 py-1">Assigned to you</p>
                <div className="flex flex-wrap gap-2">
                  {myTasks.map(t => {
                    const selected = taskIds.includes(t.id);
                    return (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setTaskIds(prev => selected ? prev.filter(id => id !== t.id) : [...prev, t.id])}
                        className={cn(
                          'px-3 py-1.5 rounded-full text-xs font-medium border transition-all',
                          selected ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                        )}
                      >
                        {t.title.length > 40 ? t.title.slice(0, 40) + '…' : t.title}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {projectTasks.length > 0 && (
              <>
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide px-1 py-1 mt-2">In your projects</p>
                <div className="flex flex-wrap gap-2">
                  {projectTasks.map(t => {
                    const selected = taskIds.includes(t.id);
                    const proj = projectName(t.projectId);
                    return (
                      <button
                        type="button"
                        key={t.id}
                        title={`${t.title}${proj ? ` — ${proj}` : ''}`}
                        onClick={() => setTaskIds(prev => selected ? prev.filter(id => id !== t.id) : [...prev, t.id])}
                        className={cn(
                          'px-3 py-1.5 rounded-full text-xs font-medium border transition-all text-left',
                          selected ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                        )}
                      >
                        {proj && <span className={cn('mr-1', selected ? 'text-indigo-100' : 'text-slate-400')}>{proj} ·</span>}
                        {t.title.length > 34 ? t.title.slice(0, 34) + '…' : t.title}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        <Textarea
          label="3. What did you accomplish? *"
          placeholder="Describe concrete outcomes and progress..."
          rows={3}
          value={accomplishments}
          onChange={e => setAccomplishments(e.target.value)}
          error={errors.accomplishments}
        />

        <div className="grid grid-cols-2 gap-4">
          <Textarea
            label="4. What is still pending?"
            placeholder="Anything unfinished..."
            rows={3}
            value={pending}
            onChange={e => setPending(e.target.value)}
          />
          <Textarea
            label="5. Plans for tomorrow *"
            placeholder="What will you focus on tomorrow?"
            rows={3}
            value={tomorrowPlan}
            onChange={e => setTomorrowPlan(e.target.value)}
            error={errors.tomorrowPlan}
          />
        </div>

        {/* Blockers */}
        <div>
          <label className="text-sm font-medium text-slate-700">6. Did you face any blockers?</label>
          <div className="flex gap-2 mt-1.5 mb-2">
            {(['no', 'yes'] as const).map(v => (
              <button
                type="button"
                key={v}
                onClick={() => setHasBlocker(v)}
                className={cn(
                  'px-4 py-1.5 rounded-lg text-sm font-medium border transition-all',
                  hasBlocker === v
                    ? v === 'yes' ? 'bg-red-50 border-red-300 text-red-700' : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                )}
              >
                {v === 'no' ? 'No blockers' : 'Yes, blocked'}
              </button>
            ))}
          </div>
          {hasBlocker === 'yes' && (
            <Textarea
              placeholder="Describe the blocker and what would help unblock you..."
              rows={2}
              value={blockerDescription}
              onChange={e => setBlockerDescription(e.target.value)}
              error={errors.blocker}
            />
          )}
        </div>

        <div className="w-48">
          <Input
            label="7. Hours spent *"
            type="number"
            min="0"
            step="0.5"
            value={hoursSpent}
            onChange={e => setHoursSpent(e.target.value)}
            error={errors.hours}
            hint="Tracked for activity reporting only."
          />
        </div>

        {/* Evidence */}
        <div>
          <label className="text-sm font-medium text-slate-700">8. Work evidence</label>
          <p className="text-xs text-slate-400 mb-2">Add screenshots, documents, PDFs or links (GitHub, Figma, Drive, video demos).</p>

          {/* Dropzone */}
          <div
            onDragOver={e => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={e => { e.preventDefault(); setDragActive(false); addFiles(e.dataTransfer.files); }}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'border-2 border-dashed rounded-xl px-4 py-6 text-center cursor-pointer transition-all',
              dragActive ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
            )}
          >
            <UploadCloud size={22} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm text-slate-600 font-medium">Drag & drop files, or click to browse</p>
            <p className="text-xs text-slate-400 mt-0.5">Images, PDFs and documents — previewed locally in this prototype</p>
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={e => addFiles(e.target.files)} />
          </div>

          {/* Link adder */}
          <div className="mt-3 grid grid-cols-[160px_1fr_1fr_auto] gap-2 items-end">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600">Link type</label>
              <select value={linkKind} onChange={e => setLinkKind(e.target.value)} className="border border-slate-200 rounded-lg px-2.5 py-2 text-sm bg-white">
                {linkKinds.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600">URL</label>
              <input value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://..." className="border border-slate-200 rounded-lg px-2.5 py-2 text-sm" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600">Description</label>
              <input value={linkDesc} onChange={e => setLinkDesc(e.target.value)} placeholder="What is this?" className="border border-slate-200 rounded-lg px-2.5 py-2 text-sm" />
            </div>
            <Button type="button" variant="secondary" onClick={addLink} icon={<Link2 size={14} />}>Add</Button>
          </div>

          {/* Evidence list */}
          {evidences.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {evidences.map(ev => (
                <div key={ev.id} className="flex items-start gap-2.5 border border-slate-200 rounded-lg p-2.5 bg-white">
                  {ev.previewUrl ? (
                    <img src={ev.previewUrl} alt={ev.name} className="w-12 h-12 rounded-md object-cover border border-slate-100 flex-shrink-0" />
                  ) : (
                    <div className="w-12 h-12 rounded-md bg-slate-50 border border-slate-100 flex items-center justify-center flex-shrink-0">
                      {evidenceIcon(ev)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-800 truncate">{ev.name}</p>
                    <p className="text-xs text-slate-400 truncate">{ev.description}</p>
                    {ev.url && <a href={ev.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="text-xs text-indigo-500 hover:underline truncate block">{ev.url}</a>}
                  </div>
                  <button onClick={() => setEvidences(prev => prev.filter(x => x.id !== ev.id))} className="text-slate-300 hover:text-red-500 transition-colors">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Textarea
          label="9. Additional comments"
          placeholder="Anything else your manager should know..."
          rows={2}
          value={additionalComments}
          onChange={e => setAdditionalComments(e.target.value)}
        />

        <div className="flex items-start gap-2 text-xs text-slate-400 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2.5">
          <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />
          After submission, this report becomes visible to your manager and the CEO, along with its evidence.
        </div>
      </div>
    </Modal>
  );
};

export default DailyReportModal;
