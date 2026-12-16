import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FolderKanban, Plus, Share2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleProjects } from '../utils/permissions';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { formatDate, cn } from '../utils/helpers';

const ProjectCreateModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { currentUser } = useAuth();
  const { teams, createProject } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departments, setDepartments] = useState<string[]>([]);
  const [deadline, setDeadline] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!currentUser || currentUser.role !== 'ceo') return null;

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'Project title is required';
    if (departments.length === 0) errs.departments = 'Select at least one department';
    if (!deadline) errs.deadline = 'Deadline is required';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const created = await createProject({
      title: title.trim(),
      description: description.trim() || 'No description provided.',
      departmentIds: departments,
      deadline,
    });
    if (!created) {
      toast('Project not created', 'The server rejected the request. Check the required fields.', 'notification');
      return;
    }
    toast('Project created', `"${created.title}" is live and participating teams were notified in realtime.`);
    onClose();
    navigate(`/projects/${created.id}`);
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Project" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>Create Project</Button></>}>
      <div className="space-y-4">
        <Input label="Project Title *" placeholder="e.g., Launch New Website" value={title} onChange={e => setTitle(e.target.value)} error={errors.title} />
        <Textarea label="Description" rows={3} placeholder="What is this project about?" value={description} onChange={e => setDescription(e.target.value)} />
        <div>
          <label className="text-sm font-medium text-slate-700">Participating departments *</label>
          <p className="text-xs text-slate-400 mb-2">Select multiple departments to create a cross-team project. Members of each department gain access.</p>
          <div className="flex flex-wrap gap-2">
            {(teams.length ? teams.map(t => t.name) : []).map(d => {
              const on = departments.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDepartments(prev => on ? prev.filter(x => x !== d) : [...prev, d])}
                  className={cn('px-3 py-1.5 rounded-full text-sm font-medium border transition-all',
                    on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300')}
                >
                  {d}
                </button>
              );
            })}
          </div>
          {errors.departments && <p className="text-xs text-red-600 mt-1">{errors.departments}</p>}
        </div>
        <Input label="Project Deadline *" type="date" value={deadline} onChange={e => setDeadline(e.target.value)} error={errors.deadline} />
      </div>
    </Modal>
  );
};

const ProjectsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { projects, tasks } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(params.get('create') === '1');

  if (!currentUser) return null;
  const visible = visibleProjects(currentUser, projects);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{currentUser.role === 'ceo' ? 'Projects' : 'My Projects'}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {currentUser.role === 'ceo'
              ? 'All projects including cross-team collaborations.'
              : 'Projects owned by your department or that you collaborate on.'}
          </p>
        </div>
        {currentUser.role === 'ceo' && (
          <button onClick={() => setCreateOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <Plus size={15} /> New Project
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<FolderKanban size={40} />} title="No projects yet" description="Projects you have access to will appear here." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visible.map(p => {
            const pTasks = tasks.filter(t => t.projectId === p.id);
            const done = pTasks.filter(t => t.status === 'completed').length;
            const progress = pTasks.length ? Math.round((done / pTasks.length) * 100) : 0;
            return (
              <Card key={p.id} hover onClick={() => navigate(`/projects/${p.id}`)}>
                <div className="p-5">
                  <div className="flex items-start justify-between mb-1.5">
                    <h3 className="font-semibold text-slate-900 leading-snug">{p.title}</h3>
                    {p.isCrossTeam && (
                      <span className="flex items-center gap-1 px-2 py-0.5 bg-violet-50 text-violet-600 rounded-full text-[10px] font-semibold uppercase flex-shrink-0">
                        <Share2 size={10} /> Cross-team
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500 line-clamp-2 mb-4">{p.description}</p>
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {p.departmentIds.map(d => (
                      <span key={d} className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs">{d}</span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span className="flex items-center gap-1"><Users size={12} /> {p.memberIds.length} members</span>
                    <span>Due {formatDate(p.deadline)}</span>
                  </div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">{pTasks.length} tasks</span>
                    <span className="font-medium text-slate-700">{progress}% complete</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ProjectCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
};

export default ProjectsPage;
