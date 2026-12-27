import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Paperclip, Link2, X, Users2, UserPlus, Mail } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input, Textarea, Select } from '../ui/Input';
import { useToast } from '../ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import type { Task, TaskPriority, Department } from '../../types';

interface TaskCreateModalProps {
  open: boolean;
  onClose: () => void;
  defaultDepartment?: Department;
}

export const TaskCreateModal: React.FC<TaskCreateModalProps> = ({ open, onClose, defaultDepartment }) => {
  const { currentUser } = useAuth();
  const { users, teams, projects, tasks, createTask } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState<Department | ''>('');
  const [projectId, setProjectId] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [parentTaskId, setParentTaskId] = useState('');
  const [emailAssignees, setEmailAssignees] = useState(false);
  const [assignToTeam, setAssignToTeam] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [deadline, setDeadline] = useState('');
  // Effort can be given in minutes or hours; it is stored in hours either way.
  const [estimateValue, setEstimateValue] = useState('8');
  const [estimateUnit, setEstimateUnit] = useState<'hours' | 'minutes'>('hours');
  const [category, setCategory] = useState('General');
  const [referenceLinks, setReferenceLinks] = useState<string[]>([]);
  const [newLink, setNewLink] = useState('');
  const [instructions, setInstructions] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open && currentUser) {
      // Start from the department this form was opened for, but only if it is a real workspace.
      const depts = currentUser.role === 'ceo' ? teams.map(t => t.name) : [currentUser.department];
      const preferred = defaultDepartment || currentUser.department;
      setTitle(''); setDescription('');
      setDepartment(depts.includes(preferred) ? preferred : '');
      setProjectId(''); setAssigneeIds([]); setAssignToTeam(false); setDeadline(''); setErrors({});
      setParentTaskId(''); setEmailAssignees(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentUser, defaultDepartment]);

  if (!currentUser) return null;

  const isCEO = currentUser.role === 'ceo';
  const isLead = currentUser.role === 'team_lead';

  const availableDepartments: Department[] = isCEO
    ? teams.map(t => t.name)
    : [currentUser.department];

  const departmentUsers = users.filter(u =>
    u.active && u.department === department && u.role !== 'ceo'
  );

  // Department → project → who you can assign: each step filters the next one.
  const availableProjects = projects.filter(p => {
    if (!department || !p.departmentIds.includes(department)) return false;
    return isCEO ? true : (p.departmentIds.includes(currentUser.department) || p.memberIds.includes(currentUser.id));
  });

  const selectedProject = projectId ? projects.find(p => p.id === projectId) : undefined;
  const assignableUsers = selectedProject
    ? users.filter(u => u.active && u.role !== 'ceo' && selectedProject.memberIds.includes(u.id))
    : departmentUsers;

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'Task title is required';
    if (!department) errs.department = 'Department is required';
    if (!deadline) errs.deadline = 'Deadline is required';
    if (!assignToTeam && assigneeIds.length === 0) errs.assignees = 'Assign at least one employee or assign to the whole team';
    if (startDate && deadline && new Date(deadline) < new Date(startDate)) errs.deadline = 'Deadline cannot be before start date';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const teamMembers = assignToTeam
      ? assignableUsers.map(u => u.id)
      : assigneeIds;

    const created = await createTask({
      title: title.trim(),
      description: description.trim() || 'No description provided.',
      department: department as Department,
      projectId: projectId || undefined,
      assigneeIds: teamMembers,
      priority,
      startDate,
      deadline,
      estimatedHours: estimateUnit === 'minutes'
        ? Math.max(1, Math.round(Number(estimateValue) || 30)) / 60
        : Math.max(0.1, Number(estimateValue) || 8),
      category,
      referenceLinks,
      instructions: instructions.trim() || undefined,
      parentTaskId: parentTaskId || undefined,
      emailAssignees,
    });

    if (!created) {
      toast('Task not created', 'The server rejected the task. Check the required fields and your permissions.', 'notification');
      return;
    }
    const mail = created.email;
    const mailLine = !emailAssignees
      ? ' Everyone involved was notified in realtime.'
      : mail && mail.sent > 0
        ? ` Emailed to ${mail.sent} ${mail.sent === 1 ? 'person' : 'people'}.`
        : mail?.skipped === 'no_email_configured'
          ? ' Email is not set up on the server yet, so nothing was mailed.'
          : ' The email could not be sent.';
    toast('Task created', `"${created.task.title}" is live.${mailLine}`);
    onClose();
    navigate(`/tasks/${created.task.id}`);
  };

  // The project's own tasks, so a new one can be hung under the work already planned.
  const projectTasks = projectId ? tasks.filter(t => t.projectId === projectId) : [];

  const toggleAssignee = (id: string) => {
    setAssigneeIds(prev => prev.includes(id) ? prev.filter(a => a !== id) : [...prev, id]);
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Task" size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="task-form" icon={<Paperclip size={14} />}>Create Task</Button>
        </>
      }
    >
      <form id="task-form" onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-4">
          <Select
            label="Department *"
            value={department}
            onChange={e => {
              const next = e.target.value as Department;
              setDepartment(next);
              setAssigneeIds([]);
              setProjectId('');
              setAssignToTeam(false);
            }}
            error={errors.department}
            options={[
              { value: '', label: 'Select department' },
              ...availableDepartments.map(d => ({ value: d, label: d })),
            ]}
          />
          <div>
            <Select
              label="Project"
              value={projectId}
              disabled={!department}
              onChange={e => { setProjectId(e.target.value); setAssigneeIds([]); setParentTaskId(''); }}
              options={[
                { value: '', label: department ? 'No project' : 'Select a department first' },
                ...availableProjects.map(p => ({ value: p.id, label: p.title })),
              ]}
            />
            <p className="text-xs text-slate-400 mt-1">
              {!department
                ? 'Pick a department to see its projects.'
                : availableProjects.length === 0
                  ? `No projects include ${department} yet — the task will be created without a project.`
                  : `${availableProjects.length} project${availableProjects.length === 1 ? '' : 's'} include ${department}.`}
            </p>
          </div>
        </div>

        {/* Part of an existing task in the same project. Always shown once a department is
            picked, so it is never invisible just because the project is still empty. */}
        {department && (
          <div>
            <Select
              label="Part of an existing task (optional)"
              value={parentTaskId}
              disabled={!projectId || projectTasks.length === 0}
              onChange={e => setParentTaskId(e.target.value)}
              options={projectTasks.length
                ? [
                    { value: '', label: 'No — this is a task of its own' },
                    ...projectTasks.map(t => ({ value: t.id, label: t.title })),
                  ]
                : [{ value: '', label: projectId ? 'This project has no tasks yet' : 'Pick a project above first' }]}
            />
            <p className="text-xs text-slate-400 mt-1">
              {!projectId
                ? 'Pick a project above and the tasks already in it are listed here.'
                : projectTasks.length === 0
                  ? 'This project has no tasks yet. Add some from the project page and they will show up here.'
                  : 'The tasks in this project are listed here. Pick one and this becomes a piece of it.'}
            </p>
          </div>
        )}

        {/* Where the task itself goes: structure first, then the work. */}
        <Input
          label="Task Title *"
          placeholder="e.g., Rebuild authentication service"
          value={title}
          onChange={e => setTitle(e.target.value)}
          error={errors.title}
        />

        <Textarea
          label="Detailed Description"
          placeholder="Describe the task in detail, including requirements and expected outcomes..."
          rows={4}
          value={description}
          onChange={e => setDescription(e.target.value)}
        />


        {/* Assignees */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700">
              Assign To * {!assignToTeam && <span className="text-slate-400 font-normal">(select one or more)</span>}
            </label>
            {(isCEO || isLead) && department && (
              <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignToTeam}
                  onChange={e => { setAssignToTeam(e.target.checked); setAssigneeIds([]); }}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <Users2 size={14} /> {selectedProject ? 'Assign to everyone on this project' : 'Assign to entire team'}
              </label>
            )}
          </div>

          {assignToTeam ? (
            <div className="border border-indigo-200 bg-indigo-50/50 rounded-lg px-4 py-3 text-sm text-indigo-700">
              This task will be assigned to {selectedProject ? <>all members of <strong>{selectedProject.title}</strong></> : <>all active members of <strong>{department}</strong></>}.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg p-2 max-h-44 overflow-y-auto">
              {assignableUsers.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-4">
                  {department ? 'No assignable people here yet.' : 'Select a department to see its members.'}
                </p>
              )}
              {selectedProject && assignableUsers.length > 0 && (
                <p className="text-xs text-slate-400 px-1 pb-1">Members of {selectedProject.title}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {assignableUsers.map(u => {
                  const selected = assigneeIds.includes(u.id);
                  return (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => toggleAssignee(u.id)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${
                        selected
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      <UserPlus size={13} />
                      {u.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {errors.assignees && <p className="text-xs text-red-600 mt-1">{errors.assignees}</p>}

          {/* Email is opt-in per task: some tasks are worth a mail, most are not. */}
          <label className="flex items-start gap-2.5 mt-3 px-3 py-2.5 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 transition-colors">
            <input
              type="checkbox"
              checked={emailAssignees}
              onChange={e => setEmailAssignees(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-indigo-600"
            />
            <span>
              <span className="text-sm font-medium text-slate-700 flex items-center gap-1.5"><Mail size={13} /> Email the assignee(s) about this task</span>
              <span className="block text-xs text-slate-400 mt-0.5">Off by default. They always get the in-app notification; this also sends them a mail.</span>
            </span>
          </label>
        </div>

        <div className={currentUser?.role === 'ceo' ? 'grid grid-cols-3 gap-4' : 'grid grid-cols-2 gap-4'}>
          {/* Priority belongs to cofounders; everyone else creates at Medium. */}
          {currentUser?.role === 'ceo' && (
            <Select
              label="Priority"
              value={priority}
              onChange={e => setPriority(e.target.value as TaskPriority)}
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
                { value: 'urgent', label: 'Urgent' },
              ]}
            />
          )}
          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
          />
          <Input
            label="Deadline *"
            type="date"
            value={deadline}
            onChange={e => setDeadline(e.target.value)}
            error={errors.deadline}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium text-slate-700">Estimated time</label>
            <div className="flex gap-2 mt-1">
              <input
                type="number"
                min="1"
                value={estimateValue}
                onChange={e => setEstimateValue(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <select
                value={estimateUnit}
                onChange={e => setEstimateUnit(e.target.value as 'hours' | 'minutes')}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="hours">Hours</option>
                <option value="minutes">Minutes</option>
              </select>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {estimateUnit === 'minutes'
                ? `Shown as ${Math.max(1, Math.round(Number(estimateValue) || 0))}m`
                : `Shown as ${Number(estimateValue) || 0}h`}
            </p>
          </div>
          <Select
            label="Task Category"
            value={category}
            onChange={e => setCategory(e.target.value)}
            options={[
              'General', 'Frontend', 'Backend', 'DevOps', 'UI/UX', 'Branding',
              'Content', 'Strategy', 'Paid Ads', 'Email', 'Enterprise', 'Onboarding',
              'Review', 'Research', 'HR', 'Procurement', 'Sales Materials',
            ].map(c => ({ value: c, label: c }))}
          />
        </div>

        {/* Reference links */}
        <div>
          <label className="text-sm font-medium text-slate-700 mb-1 block">Reference Links</label>
          <div className="flex gap-2">
            <input
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="https://..."
              value={newLink}
              onChange={e => setNewLink(e.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<Link2 size={14} />}
              onClick={() => {
                if (newLink.trim()) {
                  setReferenceLinks(prev => [...prev, newLink.trim()]);
                  setNewLink('');
                }
              }}
            >
              Add
            </Button>
          </div>
          {referenceLinks.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {referenceLinks.map((link, i) => (
                <span key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-full text-xs text-slate-600">
                  <Link2 size={11} />
                  <span className="max-w-48 truncate">{link.replace(/^https?:\/\//, '')}</span>
                  <button type="button" onClick={() => setReferenceLinks(prev => prev.filter((_, j) => j !== i))}>
                    <X size={12} className="text-slate-400 hover:text-slate-600" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <Textarea
          label="Additional Instructions"
          placeholder="Any special instructions for the assignee(s)..."
          rows={2}
          value={instructions}
          onChange={e => setInstructions(e.target.value)}
        />

        <p className="text-xs text-slate-400 flex items-center gap-1.5">
          <Paperclip size={12} />
          Attachments can be added from the task detail page after creation.
        </p>
      </form>
    </Modal>
  );
};

export default TaskCreateModal;
