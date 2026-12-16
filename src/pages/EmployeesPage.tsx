import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Users, UserPlus, Search, Pencil, ShieldOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { visibleUsers } from '../utils/permissions';
import { Card } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { formatDate, getInitials, cn } from '../utils/helpers';
import type { User, UserRole } from '../types';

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
  const [designation, setDesignation] = useState(editing?.designation || '');
  const [role, setRole] = useState<UserRole>(editing?.role || 'employee');
  const [managerId, setManagerId] = useState(editing?.managerId || '');
  const [joinDate, setJoinDate] = useState(editing?.joinDate || new Date().toISOString().split('T')[0]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!currentUser || currentUser.role !== 'ceo') return null;

  const departmentOptions = teams.length
    ? teams.map(t => ({ value: t.name, label: t.name }))
    : [{ value: 'General', label: 'General (no team workspaces yet)' }];

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Name is required';
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Valid email is required';
    if (!designation.trim()) errs.designation = 'Designation is required';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    if (editing) {
      const updated = await updateUser(editing.id, {
        name: name.trim(), email: email.trim().toLowerCase(), department,
        designation: designation.trim(), role, managerId: managerId || undefined, joinDate,
      });
      toast('Employee updated', `${name.trim()}'s profile was saved.`);
    } else {
      const created = await createUser({
        name: name.trim(), email: email.trim(), designation: designation.trim(),
        department, role, managerId: managerId || undefined, joinDate,
      });
      if (!created) {
        toast('Employee not added', 'The server rejected the request — the email may already be in use.', 'notification');
        return;
      }
      toast('Employee added', `${created.name} can sign in with password demo123.`);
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
        <div className="grid grid-cols-2 gap-4">
          <Input label="Full name *" value={name} onChange={e => setName(e.target.value)} error={errors.name} placeholder="e.g., Aman Verma" />
          <Input label="Email *" type="email" value={email} onChange={e => setEmail(e.target.value)} error={errors.email} placeholder="aman@startup.com" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Designation *" value={designation} onChange={e => setDesignation(e.target.value)} error={errors.designation} placeholder="e.g., Backend Engineer" />
          <Select label="Department" value={department} onChange={e => setDepartment(e.target.value)} options={departmentOptions} />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Select label="Role" value={role} onChange={e => setRole(e.target.value as UserRole)} options={[
            { value: 'employee', label: 'Team Member' },
            { value: 'team_lead', label: 'Team Lead' },
            { value: 'ceo', label: 'Super Admin (CEO)' },
          ]} />
          <Select label="Manager" value={managerId} onChange={e => setManagerId(e.target.value)} options={managerOptions} />
          <Input label="Joining date" type="date" value={joinDate} onChange={e => setJoinDate(e.target.value)} />
        </div>
        {!editing && (
          <p className="text-xs text-slate-400 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2.5">
            Prototype: the new account's password will be <code className="font-mono bg-slate-100 px-1 rounded">demo123</code>. In production, accounts would use secure individual authentication with emailed invitations.
          </p>
        )}
      </div>
    </Modal>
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

  const scoped = useMemo(() => visibleUsers(currentUser!, users).filter(u => u.role !== 'ceo'), [users, currentUser]);

  const rows = scoped.filter(u => {
    if (deptFilter !== 'all' && u.department !== deptFilter) return false;
    if (search && !(`${u.name} ${u.email} ${u.designation}`.toLowerCase().includes(search.toLowerCase()))) return false;
    return true;
  });

  const deactivate = async (u: User) => {
    await updateUser(u.id, { active: !u.active });
    toast(u.active ? 'Account deactivated' : 'Account reactivated', `${u.name} can ${u.active ? 'no longer' : 'now'} sign in.`);
    setConfirmDeactivate(null);
  };

  if (!currentUser) return null;
  const isCEO = currentUser.role === 'ceo';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isCEO ? 'Everyone in the organization.' : `People you can see — your department and project collaborators.`}
          </p>
        </div>
        {isCEO && (
          <button onClick={() => { setEditing(null); setFormOpen(true); }} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
            <UserPlus size={15} /> Add Employee
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52 max-w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, role..." className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white">
          <option value="all">All departments</option>
          {teams.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
        </select>
        <span className="text-xs text-slate-400 ml-auto">{rows.length} people</span>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Users size={40} />} title="No employees found" description="Try adjusting your search or filters." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map(u => {
            const assigned = tasks.filter(t => t.assigneeIds.includes(u.id));
            const completed = assigned.filter(t => t.status === 'completed');
            const reportCount = reports.filter(r => r.employeeId === u.id && !r.isDraft).length;
            return (
              <Card key={u.id} hover onClick={() => navigate(`/employees/${u.id}`)}>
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
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-4 text-center border-t border-slate-100 pt-3">
                    <div><p className="text-base font-bold text-slate-800">{assigned.length}</p><p className="text-[10px] text-slate-400 uppercase">Tasks</p></div>
                    <div><p className="text-base font-bold text-emerald-600">{completed.length}</p><p className="text-[10px] text-slate-400 uppercase">Done</p></div>
                    <div><p className="text-base font-bold text-indigo-600">{reportCount}</p><p className="text-[10px] text-slate-400 uppercase">Reports</p></div>
                  </div>
                  <p className="text-xs text-slate-400 mt-3">Joined {formatDate(u.joinDate)}</p>
                  {isCEO && (
                    <div className="flex gap-2 mt-3" onClick={e => e.stopPropagation()}>
                      <button onClick={() => { setEditing(u); setFormOpen(true); }} className="flex items-center gap-1.5 flex-1 justify-center px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors">
                        <Pencil size={12} /> Edit
                      </button>
                      <button onClick={() => setConfirmDeactivate(u)} className={cn('flex items-center gap-1.5 flex-1 justify-center px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                        u.active ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100')}>
                        <ShieldOff size={12} /> {u.active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <EmployeeFormModal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null); }} editing={editing} />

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
