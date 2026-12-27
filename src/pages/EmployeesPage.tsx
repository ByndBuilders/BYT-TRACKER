import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Users, UserPlus, Search, Pencil, ShieldOff, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleUsers } from '../utils/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { formatDate, getInitials, cn } from '../utils/helpers';
import type { User, UserRole, Task, DailyReport } from '../types';

const EmployeeFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editing?: User | null;
}> = ({ open, onClose, editing }) => {
  const { currentUser } = useAuth();
  const { users, teams, createUser, updateUser } = useApp();
  const { toast } = useToast();

  const [name, setName] = useState(editing?.name || '');
  const [email, setEmail] = useState(editing?.email || '');
  const [department, setDepartment] = useState<string>(editing?.department || '');
  const [newDepartment, setNewDepartment] = useState('');
  const [designation, setDesignation] = useState(editing?.designation || '');
  const [role, setRole] = useState<UserRole>(editing?.role || 'employee');
  const [managerId, setManagerId] = useState(editing?.managerId || '');
  const [joinDate, setJoinDate] = useState(editing?.joinDate || new Date().toISOString().split('T')[0]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!currentUser || currentUser.role !== 'ceo') return null;

  // Department is optional: with no team workspaces yet there is nothing to pick,
  // and blocking the form there made adding people impossible. It can also be a
  // department that does not exist yet, which creates its workspace.
  const NEW_DEPT = '__new__';
  const known = teams.map(t => t.name);
  const departmentOptions = [
    { value: '', label: 'No department yet' },
    ...known.map(n => ({ value: n, label: n })),
    ...(editing?.department && !known.includes(editing.department) && editing.department !== 'Unassigned'
      ? [{ value: editing.department, label: editing.department }]
      : []),
    { value: NEW_DEPT, label: '+ Add a new department' },
  ];
  const addingDepartment = department === NEW_DEPT;

  const generatePassword = () => {
    const alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    setPassword(Array.from(bytes).map(b => alphabet[b % alphabet.length]).join(''));
    setShowPassword(true);
    setErrors(prev => ({ ...prev, password: '' }));
  };

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Name is required';
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Valid email is required';
    if (!designation.trim()) errs.designation = 'Designation is required';
    if (addingDepartment && !newDepartment.trim()) errs.department = 'Name the new department';
    if (!editing && password.length < 6) errs.password = 'Use at least 6 characters';
    setErrors(errs);
    setFormError('');
    if (Object.keys(errs).length) return;

    const departmentValue = addingDepartment ? newDepartment.trim() : department;

    if (editing) {
      await updateUser(editing.id, {
        name: name.trim(), email: email.trim().toLowerCase(), department: departmentValue,
        designation: designation.trim(), role, managerId: managerId || undefined, joinDate,
      });
      toast('Employee updated', `${name.trim()}'s profile was saved.`);
    } else {
      let created = null;
      try {
        created = await createUser({
          name: name.trim(), email: email.trim(), designation: designation.trim(),
          department: departmentValue, role, managerId: managerId || undefined, joinDate,
          password,
        });
      } catch (err: any) {
        setFormError(err?.message || 'The account could not be created.');
        return;
      }
      if (!created) {
        setFormError('The account could not be created.');
        return;
      }
      toast('Account created', `${created.name} can sign in now with the email and password you set.`);
    }
    onClose();
  };

  const managerOptions = [
    { value: '', label: 'No manager' },
    ...users.filter(u => u.id !== editing?.id && (u.role === 'ceo' || u.role === 'team_lead')).map(u => ({ value: u.id, label: `${u.name} (${u.department} lead)` })),
  ];

  return (
    <Modal open={open} onClose={onClose} title={editing ? `Edit ${editing.name}` : 'Add Employee'} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{editing ? 'Save changes' : 'Add employee'}</Button></>}>
      <div className="space-y-4">
        {formError && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
            <span>{formError}</span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Input label="Full name *" value={name} onChange={e => setName(e.target.value)} error={errors.name} placeholder="e.g., Aman Verma" />
          <Input label="Email *" type="email" value={email} onChange={e => setEmail(e.target.value)} error={errors.email} placeholder="aman@startup.com" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Designation *" value={designation} onChange={e => setDesignation(e.target.value)} error={errors.designation} placeholder="e.g., Backend Engineer" />
          <div>
            <Select label="Department" value={department} onChange={e => { setDepartment(e.target.value); if (errors.department) setErrors(prev => ({ ...prev, department: '' })); }} options={departmentOptions} error={errors.department} />
            {addingDepartment ? (
              <input
                value={newDepartment}
                onChange={e => { setNewDepartment(e.target.value); if (errors.department) setErrors(prev => ({ ...prev, department: '' })); }}
                placeholder="New department name, e.g. Marketing"
                autoFocus
                className={cn('w-full border rounded-lg px-3 py-2 text-sm mt-2 focus:outline-none focus:ring-2 focus:ring-indigo-500',
                  errors.department ? 'border-red-300' : 'border-slate-200')}
              />
            ) : null}
            {addingDepartment ? (
              <p className="text-xs text-slate-400 mt-1">
                A workspace for this department is created with it, so tasks and projects can use it straight away.
              </p>
            ) : teams.length === 0 ? (
              <p className="text-xs text-slate-400 mt-1">
                No team workspaces yet — leave this blank, or pick "+ Add a new department" to create one now.
              </p>
            ) : null}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Select label="Role" value={role} onChange={e => setRole(e.target.value as UserRole)} options={[
            { value: 'employee', label: 'Team Member' },
            { value: 'team_lead', label: 'Team Lead' },
            { value: 'ceo', label: 'Cofounder (full access)' },
          ]} />
          <Select label="Manager" value={managerId} onChange={e => setManagerId(e.target.value)} options={managerOptions} />
          <Input label="Joining date" type="date" value={joinDate} onChange={e => setJoinDate(e.target.value)} />
        </div>
        {role === 'ceo' && (
          <div className="flex flex-wrap items-center gap-2 -mt-1">
            <span className="text-xs text-slate-400">Leadership title:</span>
            {LEADERSHIP_TITLES.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => { setDesignation(t); setErrors(prev => ({ ...prev, designation: '' })); }}
                className={cn('px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                  designation.trim().toUpperCase() === t
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300')}
              >
                {t}
              </button>
            ))}
            <span className="text-xs text-slate-400">— or type any title above. CEO sits at the top of the Employees chart.</span>
          </div>
        )}
        {!editing && (
          <div>
            <label className="text-sm font-medium text-slate-700">Password *</label>
            <div className="flex gap-2 mt-1">
              <div className="relative flex-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors(prev => ({ ...prev, password: '' }));
                  }}
                  placeholder="At least 6 characters"
                  className={cn('w-full border rounded-lg pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500',
                    errors.password ? 'border-red-300' : 'border-slate-200')}
                />
                <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <Button type="button" variant="secondary" onClick={generatePassword} icon={<KeyRound size={14} />}>Generate</Button>
            </div>
            {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password}</p>}
            <p className="text-xs text-slate-400 mt-1.5">
              They sign in with this email and password straight away — copy it before you close this. Only cofounders see this form.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
};

const ResetPasswordModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { currentUser } = useAuth();
  const { users, resetPassword } = useApp();
  const { toast } = useToast();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!currentUser || currentUser.role !== 'ceo') return null;

  // Every account, cofounders included: they are not in the grid below but still need a reset.
  const personOptions = [
    { value: '', label: 'Choose a person' },
    ...users.slice().sort((a, b) => a.name.localeCompare(b.name)).map(u => ({
      value: u.id,
      label: `${u.name} - ${u.email}${u.role === 'ceo' ? ' (cofounder)' : u.role === 'team_lead' ? ' (team lead)' : ''}${u.active ? '' : ' - deactivated'}`,
    })),
  ];

  const generatePassword = () => {
    const alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    setPassword(Array.from(bytes).map(b => alphabet[b % alphabet.length]).join(''));
    setShowPassword(true);
    setErrors(prev => ({ ...prev, password: '' }));
  };

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!userId) errs.person = 'Choose who this password is for';
    if (password.length < 6) errs.password = 'Use at least 6 characters';
    setErrors(errs);
    setFormError('');
    if (Object.keys(errs).length) return;

    const person = users.find(u => u.id === userId);
    try {
      await resetPassword(userId, password);
    } catch (err: any) {
      setFormError(err?.message || 'The password could not be reset.');
      return;
    }
    toast('Password reset', `${person?.name || 'They'} can sign in with the new password now.`);
    setUserId('');
    setPassword('');
    setShowPassword(false);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Reset a password" size="md"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>Reset password</Button></>}>
      <div className="space-y-4">
        {formError && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
            <span>{formError}</span>
          </div>
        )}
        <div>
          <Select label="Person" value={userId} onChange={e => setUserId(e.target.value)} options={personOptions} />
          {errors.person && <p className="text-xs text-red-600 mt-1">{errors.person}</p>}
        </div>
        <div>
          <label className="text-sm font-medium text-slate-700">New password *</label>
          <div className="flex gap-2 mt-1">
            <div className="relative flex-1">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  if (errors.password) setErrors(prev => ({ ...prev, password: '' }));
                }}
                placeholder="At least 6 characters"
                className={cn('w-full border rounded-lg pl-3 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500',
                  errors.password ? 'border-red-300' : 'border-slate-200')}
              />
              <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <Button type="button" variant="secondary" onClick={generatePassword} icon={<KeyRound size={14} />}>Generate</Button>
          </div>
          {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password}</p>}
          <p className="text-xs text-slate-400 mt-1.5">
            The old password stops working immediately and they sign in with this one. Copy it before you close this. Only cofounders can do this.
          </p>
        </div>
      </div>
    </Modal>
  );
};

const LEADERSHIP_TITLES = ['CEO', 'CTO', 'CFO', 'CMO', 'COO'];

/** Where a cofounder sits in the leadership chart, read from their designation. */
const leadershipRank = (u: User): number => {
  const d = (u.designation || '').toLowerCase();
  if (/\bceo\b|chief executive|\bfounder\b|\bowner\b/.test(d)) return 0;
  if (/\bcto\b|chief techn/.test(d)) return 1;
  if (/\bcfo\b|chief fin/.test(d)) return 2;
  if (/\bcmo\b|chief mark/.test(d)) return 3;
  if (/\bcoo\b|chief oper/.test(d)) return 4;
  return 5;
};

const ROLE_LABEL: Record<UserRole, string> = {
  ceo: 'Cofounder',
  team_lead: 'Team Lead',
  employee: 'Team Member',
};

const PersonCard: React.FC<{
  u: User;
  tasks: Task[];
  reports: DailyReport[];
  users: User[];
  canManage: boolean;
  isSelf?: boolean;
  lead?: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
}> = ({ u, tasks, reports, users, canManage, isSelf, lead, onOpen, onEdit, onToggleActive }) => {
  const assigned = tasks.filter(t => t.assigneeIds.includes(u.id));
  const completed = assigned.filter(t => t.status === 'completed');
  const reportCount = reports.filter(r => r.employeeId === u.id && !r.isDraft).length;
  const manager = users.find(x => x.id === u.managerId);
  return (
    <Card hover onClick={onOpen} className={cn(lead && 'ring-1 ring-indigo-100')}>
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar initials={u.avatar} size="xl" name={u.name} />
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">{u.name}</p>
              <p className="text-xs text-slate-500 truncate">{u.designation}</p>
              <p className="text-xs text-slate-400 truncate">{u.email}</p>
            </div>
          </div>
          {!u.active && <span className="px-2 py-0.5 bg-slate-100 text-slate-400 rounded-full text-xs">Inactive</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs">{u.department}</span>
          {u.role === 'team_lead' && <span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-full text-xs font-medium">Team Lead</span>}
          {manager && <span className="px-2 py-0.5 bg-slate-50 text-slate-500 rounded-full text-xs">Reports to {manager.name.split(' ')[0]}</span>}
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4 text-center border-t border-slate-100 pt-3">
          <div><p className="text-base font-bold text-slate-800">{assigned.length}</p><p className="text-[10px] text-slate-400 uppercase">Tasks</p></div>
          <div><p className="text-base font-bold text-emerald-600">{completed.length}</p><p className="text-[10px] text-slate-400 uppercase">Done</p></div>
          <div><p className="text-base font-bold text-indigo-600">{reportCount}</p><p className="text-[10px] text-slate-400 uppercase">Reports</p></div>
        </div>
        <p className="text-xs text-slate-400 mt-3">Joined {formatDate(u.joinDate)}</p>
        {canManage && (
          <div className="flex gap-2 mt-3" onClick={e => e.stopPropagation()}>
            <button onClick={onEdit} className="flex items-center gap-1.5 flex-1 justify-center px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors">
              <Pencil size={12} /> Edit
            </button>
            {!isSelf && (
              <button onClick={onToggleActive} className={cn('flex items-center gap-1.5 flex-1 justify-center px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                u.active ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100')}>
                <ShieldOff size={12} /> {u.active ? 'Deactivate' : 'Reactivate'}
              </button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

/** A cofounder in the leadership chart: title first, because that is the hierarchy. */
const LeaderCard: React.FC<{
  u: User;
  users: User[];
  canManage: boolean;
  isSelf?: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
}> = ({ u, users, canManage, isSelf, onOpen, onEdit, onToggleActive }) => {
  const manager = users.find(x => x.id === u.managerId);
  return (
    <div className="w-full max-w-xs">
      <Card hover onClick={onOpen} className="border-indigo-100">
        <div className="p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="px-2 py-0.5 bg-indigo-600 text-white rounded-md text-[11px] font-semibold tracking-wide uppercase">
              {u.designation || 'Cofounder'}
            </span>
            {!u.active && <span className="px-2 py-0.5 bg-slate-100 text-slate-400 rounded-full text-xs">Inactive</span>}
          </div>
          <div className="flex items-center gap-3 mt-3 min-w-0">
            <Avatar initials={u.avatar} size="xl" name={u.name} />
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">{u.name}</p>
              <p className="text-xs text-slate-400 truncate">{u.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs">{u.department}</span>
            {manager && <span className="px-2 py-0.5 bg-slate-50 text-slate-500 rounded-full text-xs">Reports to {manager.name.split(' ')[0]}</span>}
          </div>
          {canManage && (
            <div className="flex gap-2 mt-3" onClick={e => e.stopPropagation()}>
              <button onClick={onEdit} className="flex items-center gap-1.5 flex-1 justify-center px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors">
                <Pencil size={12} /> Edit
              </button>
              {!isSelf && (
                <button onClick={onToggleActive} className={cn('flex items-center gap-1.5 flex-1 justify-center px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                  u.active ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100')}>
                  <ShieldOff size={12} /> {u.active ? 'Deactivate' : 'Reactivate'}
                </button>
              )}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

const EmployeesPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { users, tasks, reports, teams, updateUser } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { toast } = useToast();

  const [formOpen, setFormOpen] = useState(params.get('create') === '1');
  const [editing, setEditing] = useState<User | null>(null);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [confirmDeactivate, setConfirmDeactivate] = useState<User | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const matches = (u: User) => {
    if (deptFilter !== 'all' && u.department !== deptFilter) return false;
    if (search && !(`${u.name} ${u.email} ${u.designation} ${u.department}`.toLowerCase().includes(search.toLowerCase()))) return false;
    return true;
  };

  const scoped = useMemo(
    () => (currentUser ? visibleUsers(currentUser, users).filter(matches) : []),
    [users, currentUser, search, deptFilter]
  );

  // Cofounders are the leadership layer. The founder's account is the first one created
  // (it owns the workspace), so that person sits on top and the rest of the C-suite hangs
  // under them, ordered by title: CTO, CFO, CMO, COO, then anyone else.
  const leadership = useMemo(() => scoped.filter(u => u.role === 'ceo'), [scoped]);
  const topLeader = leadership.length > 1 ? leadership[0] : undefined;
  const otherLeaders = useMemo(
    () => (topLeader ? leadership.filter(u => u.id !== topLeader.id) : leadership)
      .slice()
      .sort((a, b) => leadershipRank(a) - leadershipRank(b) || a.name.localeCompare(b.name)),
    [leadership, topLeader]
  );

  // Everyone else, grouped by department, with that department's lead first.
  const departments = useMemo(() => {
    const map = new Map<string, User[]>();
    scoped.filter(u => u.role !== 'ceo').forEach(u => {
      const key = u.department || 'Unassigned';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(u);
    });
    return Array.from(map.entries())
      .map(([name, people]) => ({
        name,
        lead: teams.find(t => t.name === name)?.leadId,
        people: people.slice().sort((a, b) => {
          const ar = a.role === 'team_lead' ? 0 : 1;
          const br = b.role === 'team_lead' ? 0 : 1;
          return ar - br || a.name.localeCompare(b.name);
        }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [scoped, teams]);

  const totalPeople = leadership.length + departments.reduce((n, d) => n + d.people.length, 0);

  const deactivate = async (u: User) => {
    await updateUser(u.id, { active: !u.active });
    toast(u.active ? 'Account deactivated' : 'Account reactivated', `${u.name} can ${u.active ? 'no longer' : 'now'} sign in.`);
    setConfirmDeactivate(null);
  };

  if (!currentUser) return null;
  const isCEO = currentUser.role === 'ceo';

  const cardProps = (u: User, lead?: boolean) => ({
    u, tasks, reports, users, canManage: isCEO, isSelf: u.id === currentUser.id, lead,
    onOpen: () => navigate(`/employees/${u.id}`),
    onEdit: () => { setEditing(u); setFormOpen(true); },
    onToggleActive: () => setConfirmDeactivate(u),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isCEO ? 'The whole organization, from the C-suite down through every department.' : `People you can see — your department and project collaborators.`}
          </p>
        </div>
        {isCEO && (
          <div className="flex items-center gap-2">
            <button onClick={() => setResetOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors">
              <KeyRound size={15} /> Reset password
            </button>
            <button onClick={() => { setEditing(null); setFormOpen(true); }} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
              <UserPlus size={15} /> Add Employee
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52 max-w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, designation..." className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
          <option value="all">All departments</option>
          {teams.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
        </select>
        <span className="text-xs text-slate-400 ml-auto">{totalPeople} people</span>
      </div>

      {totalPeople === 0 ? (
        <EmptyState icon={<Users size={40} />} title="No employees found" description="Try adjusting your search or filters." />
      ) : (
        <>
          {/* Leadership */}
          {leadership.length > 0 && (
            <Card>
              <CardHeader className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Leadership</h2>
                <span className="text-xs text-slate-400">{leadership.length} cofounder{leadership.length === 1 ? '' : 's'}</span>
              </CardHeader>
              <div className="px-5 pb-6">
                {topLeader ? (
                  <>
                    <div className="flex justify-center">
                      <LeaderCard u={topLeader} users={users} canManage={isCEO} isSelf={topLeader.id === currentUser.id} onOpen={() => navigate(`/employees/${topLeader.id}`)} onEdit={() => { setEditing(topLeader); setFormOpen(true); }} onToggleActive={() => setConfirmDeactivate(topLeader)} />
                    </div>
                    {otherLeaders.length > 0 && (
                      <>
                        <div className="flex justify-center"><div className="w-px h-5 bg-slate-200" /></div>
                        <div className="flex justify-center"><div className="h-px bg-slate-200 w-2/3" /></div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 pt-0">
                          {otherLeaders.map(u => (
                            <div key={u.id} className="flex flex-col items-center">
                              <div className="w-px h-5 bg-slate-200" />
                              <LeaderCard u={u} users={users} canManage={isCEO} isSelf={u.id === currentUser.id} onOpen={() => navigate(`/employees/${u.id}`)} onEdit={() => { setEditing(u); setFormOpen(true); }} onToggleActive={() => setConfirmDeactivate(u)} />
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {leadership.map(u => (
                      <LeaderCard key={u.id} u={u} users={users} canManage={isCEO} isSelf={u.id === currentUser.id} onOpen={() => navigate(`/employees/${u.id}`)} onEdit={() => { setEditing(u); setFormOpen(true); }} onToggleActive={() => setConfirmDeactivate(u)} />
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* Departments */}
          {departments.map(d => {
            const lead = d.people.find(p => p.id === d.lead) || d.people.find(p => p.role === 'team_lead');
            return (
              <div key={d.name}>
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <h2 className="text-base font-semibold text-slate-900">{d.name}</h2>
                  <span className="text-xs text-slate-400">{d.people.length} {d.people.length === 1 ? 'person' : 'people'}</span>
                  {lead ? (
                    <span className="text-xs px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-full">Lead: {lead.name}</span>
                  ) : (
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-400 rounded-full">No team lead yet</span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {d.people.map(u => (
                    <PersonCard key={u.id} {...cardProps(u, u.id === lead?.id)} />
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}

      <EmployeeFormModal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null); }} editing={editing} />
      <ResetPasswordModal open={resetOpen} onClose={() => setResetOpen(false)} />

      {/* Deactivate confirmation */}
      <Modal open={!!confirmDeactivate} onClose={() => setConfirmDeactivate(null)} title={confirmDeactivate?.active ? 'Deactivate account?' : 'Reactivate account?'} size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDeactivate(null)}>Cancel</Button>
            <Button variant={confirmDeactivate?.active ? 'danger' : 'primary'} onClick={() => confirmDeactivate && deactivate(confirmDeactivate)}>
              {confirmDeactivate?.active ? 'Deactivate' : 'Reactivate'}
            </Button>
          </>
        }>
        <p className="text-sm text-slate-600">
          {confirmDeactivate?.active
            ? `${confirmDeactivate.name} will no longer be able to sign in, but their tasks and reports remain intact.`
            : `${confirmDeactivate?.name} will regain access to their account.`}
        </p>
      </Modal>
    </div>
  );
};

export default EmployeesPage;
