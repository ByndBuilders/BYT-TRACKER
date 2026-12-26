import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Plus, Copy, Check, Users, ShieldCheck, FolderKanban, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { Input, Textarea, Select } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { formatDate, cn } from '../utils/helpers';
import type { Team } from '../types';

const WorkspacePage: React.FC = () => {
  const { currentUser } = useAuth();
  const { teams, users, projects, createTeam, updateTeam, deleteTeam, updateProject } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [memberEmails, setMemberEmails] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [copiedTeam, setCopiedTeam] = useState<string | null>(null);
  const [manageTeam, setManageTeam] = useState<Team | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Team | null>(null);

  if (!currentUser || currentUser.role !== 'ceo') return null;

  const createTeamAndGo = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Team name is required';
    if (teams.some(t => t.name.toLowerCase() === name.trim().toLowerCase())) errs.name = 'A team with this name already exists';
    // The lead is optional; only check the email when one was typed.
    const lead = leadEmail.trim()
      ? users.find(u => u.email.toLowerCase() === leadEmail.trim().toLowerCase())
      : undefined;
    if (leadEmail.trim() && !lead) errs.lead = 'No account with that email — leave it blank for no lead yet';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const members = memberEmails
      .map(e => users.find(u => u.email.toLowerCase() === e.toLowerCase())?.id)
      .filter(Boolean) as string[];

    const created = await createTeam({
      name: name.trim(),
      description: description.trim() || 'No description provided.',
      leadId: lead?.id || '',
      memberIds: members,
    });
    if (!created) {
      toast('Team not created', 'The server rejected the request — check the team name and lead.', 'notification');
      return;
    }
    toast('Workspace created', `The ${created.name} workspace is live; members were notified in realtime.`);
    setCreateOpen(false);
    setName(''); setDescription(''); setLeadEmail(''); setMemberEmails([]);
    navigate(`/team/${created.name.toLowerCase()}`);
  };

  const copyCredentials = (team: Team) => {
    const lead = users.find(u => u.id === team.leadId);
    const text = [
      `${team.name} workspace — bynd-tracker`,
      lead ? `Team lead sign-in: ${lead.email}` : 'Team lead: not assigned yet',
      `(Leads sign in with their own account password — accounts are created via sign-up.)`,
    ].join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedTeam(team.id);
    setTimeout(() => setCopiedTeam(null), 2000);
  };

  const cofounderIds = () => users.filter(u => u.role === 'ceo').map(u => u.id);

  const toggleMember = async (team: Team, userId: string) => {
    const memberIds = team.memberIds.includes(userId)
      ? team.memberIds.filter(id => id !== userId)
      : [...team.memberIds, userId];
    await updateTeam(team.id, { memberIds });
  };

  const toggleProjectAccess = async (team: Team, projectId: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    const has = project.departmentIds.includes(team.name);
    const departmentIds = has
      ? project.departmentIds.filter(d => d !== team.name)
      : [...project.departmentIds, team.name];
    // keep cofounders project members so CEO visibility never breaks
    const memberIds = has
      ? Array.from(new Set([...project.memberIds.filter(id => !team.memberIds.includes(id)), ...cofounderIds()]))
      : Array.from(new Set([...project.memberIds, ...team.memberIds]));
    await updateProject(projectId, { departmentIds, memberIds, isCrossTeam: departmentIds.length > 1 });
  };

  const removeTeam = async (team: Team) => {
    await deleteTeam(team.id);
    toast('Workspace deleted', `The ${team.name} workspace was removed.`);
    setConfirmDelete(null);
  };

  const availableLeads = users.filter(u => u.active && u.role !== 'ceo');
  const availableMembers = users.filter(u => u.active && u.role === 'employee');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Workspace Management</h1>
          <p className="text-sm text-slate-500 mt-1">Create teams, manage membership, roles, and cross-team project access.</p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm">
          <Plus size={15} /> Create Team
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {teams.map(team => {
          const lead = users.find(u => u.id === team.leadId);
          const teamProjects = projects.filter(p => p.departmentIds.includes(team.name));
          return (
            <Card key={team.id}>
              <div className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 bg-slate-800 text-white rounded-lg flex items-center justify-center text-xs font-bold">
                      {team.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">{team.name}</p>
                      <p className="text-xs text-slate-400">Created {formatDate(team.createdAt)}</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-slate-500 line-clamp-2 mb-3">{team.description}</p>
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-3">
                  <Users size={13} /> {team.memberIds.length} members · Lead: {lead?.name || 'No lead yet'}
                </div>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {teamProjects.length === 0 && <span className="text-xs text-slate-400">No projects assigned.</span>}
                  {teamProjects.map(p => (
                    <span key={p.id} className="px-2 py-0.5 bg-violet-50 text-violet-600 rounded-full text-xs">{p.title}</span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => navigate(`/team/${team.name.toLowerCase()}`)} className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors">
                    <ShieldCheck size={12} /> Open dashboard
                  </button>
                  <button onClick={() => setManageTeam(team)} className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors">
                    <Users size={12} /> Manage access
                  </button>
                  <button onClick={() => copyCredentials(team)} className="flex items-center justify-center px-2.5 py-1.5 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors" title="Copy simulated team login details">
                    {copiedTeam === team.id ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  </button>
                  <button onClick={() => setConfirmDelete(team)} className="flex items-center justify-center px-2.5 py-1.5 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors" title="Delete team">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Access management explanation */}
      <Card>
        <CardHeader><h2 className="font-semibold text-slate-900 flex items-center gap-2"><Building2 size={16} /> How access works</h2></CardHeader>
        <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="border border-slate-100 rounded-xl p-4">
            <p className="font-semibold text-slate-800 mb-1">Team dashboards are private</p>
            <p className="text-slate-500 text-xs">Members of a department see their own workspace only. The CEO sees every workspace.</p>
          </div>
          <div className="border border-slate-100 rounded-xl p-4">
            <p className="font-semibold text-slate-800 mb-1">Cross-team projects are scoped</p>
            <p className="text-slate-500 text-xs">Collaborators on shared projects see the project and their own tasks — never the other department's private dashboard.</p>
          </div>
          <div className="border border-slate-100 rounded-xl p-4">
            <p className="font-semibold text-slate-800 mb-1">Prototype authentication</p>
            <p className="text-slate-500 text-xs">Team logins simulated with demo passwords. Production would enforce individual accounts and server-side permissions.</p>
          </div>
        </div>
      </Card>

      {/* Create team modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Team Workspace" size="lg"
        footer={<><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button><Button onClick={createTeamAndGo}>Create Team</Button></>}>
        <div className="space-y-4">
          <Input label="Team name *" value={name} onChange={e => setName(e.target.value)} error={errors.name} placeholder="e.g., Customer Success" />
          <Textarea label="Team description" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="What does this team do?" />
          <div>
            <Select
              label="Team lead (optional)"
              value={leadEmail}
              onChange={e => { setLeadEmail(e.target.value); if (errors.lead) setErrors(prev => ({ ...prev, lead: '' })); }}
              error={errors.lead}
              options={[
                { value: '', label: 'No lead yet' },
                ...availableLeads.map(u => ({ value: u.email, label: `${u.name} — ${u.designation}` })),
              ]}
            />
            {!leadEmail.trim() && (
              <p className="text-xs text-slate-400 mt-1">The workspace is created without a lead. You can set one later under Manage access.</p>
            )}
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700">Add team members</label>
            <p className="text-xs text-slate-400 mb-2">Members gain access to this team's private dashboard.</p>
            <div className="border border-slate-200 rounded-lg p-2 max-h-44 overflow-y-auto flex flex-wrap gap-2">
              {availableMembers.map(u => {
                const on = memberEmails.includes(u.email);
                return (
                  <button key={u.id} type="button" onClick={() => setMemberEmails(prev => on ? prev.filter(e => e !== u.email) : [...prev, u.email])}
                    className={cn('px-3 py-1.5 rounded-full text-xs font-medium border transition-all',
                      on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300')}>
                    {u.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      {/* Manage access modal */}
      <Modal open={!!manageTeam} onClose={() => setManageTeam(null)} title={`Manage access — ${manageTeam?.name || ''}`} size="lg"
        footer={<Button variant="secondary" onClick={() => setManageTeam(null)}>Done</Button>}>
        {manageTeam && (
          <div className="space-y-5">
            {/* Lead */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Team lead</h4>
              <Select
                value={users.find(u => u.id === manageTeam.leadId)?.email || ''}
                onChange={e => {
                  const email = e.target.value;
                  const newLead = users.find(u => u.email === email);
                  if (email && !newLead) return;
                  // An empty value clears the lead, which a workspace can go without.
                  updateTeam(manageTeam.id, { leadId: newLead ? newLead.id : '' });
                }}
                options={[
                  { value: '', label: 'No lead yet' },
                  ...users.filter(u => u.role !== 'ceo' && u.active).map(u => ({ value: u.email, label: `${u.name} — ${u.designation}` })),
                ]}
              />
            </div>

            {/* Membership */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Dashboard access (membership)</h4>
              <div className="border border-slate-200 rounded-lg p-2 max-h-56 overflow-y-auto divide-y divide-slate-50">
                {users.filter(u => u.role !== 'ceo').map(u => {
                  const on = manageTeam.memberIds.includes(u.id);
                  return (
                    <label key={u.id} className="flex items-center gap-3 px-2 py-2 cursor-pointer hover:bg-slate-50 rounded-lg">
                      <input type="checkbox" checked={on} onChange={() => toggleMember(manageTeam, u.id)} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                      <Avatar initials={u.avatar} size="xs" />
                      <span className="text-sm text-slate-700 flex-1">{u.name}</span>
                      <span className="text-xs text-slate-400">{u.designation}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Project-level permissions */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Project-level access</h4>
              <div className="border border-slate-200 rounded-lg p-2 space-y-1">
                {projects.map(p => {
                  const on = p.departmentIds.includes(manageTeam.name);
                  return (
                    <label key={p.id} className="flex items-center gap-3 px-2 py-2 cursor-pointer hover:bg-slate-50 rounded-lg">
                      <input type="checkbox" checked={on} onChange={() => toggleProjectAccess(manageTeam, p.id)} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                      <FolderKanban size={13} className="text-slate-400" />
                      <span className="text-sm text-slate-700 flex-1">{p.title}</span>
                      {p.isCrossTeam && <span className="text-xs text-violet-500">cross-team</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirmation */}
      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete team workspace?" size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => confirmDelete && removeTeam(confirmDelete)}>Delete team</Button>
          </>
        }>
        <p className="text-sm text-slate-600">
          The "{confirmDelete?.name}" workspace will be removed. Members keep their accounts and tasks, but the private dashboard will no longer exist.
        </p>
      </Modal>
    </div>
  );
};

export default WorkspacePage;
