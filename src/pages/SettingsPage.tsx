import React, { useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Tabs } from '../components/ui/Tabs';
import { Button } from '../components/ui/Button';
import { Input, Textarea, Select } from '../components/ui/Input';
import { Avatar } from '../components/ui/Avatar';
import { cn } from '../utils/helpers';

const SettingsPage: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const { users, teams, tasks, projects, reports, updateUser } = useApp();

  const [tab, setTab] = useState('profile');
  const [name, setName] = useState(currentUser?.name || '');
  const [designation, setDesignation] = useState(currentUser?.designation || '');
  const [saved, setSaved] = useState(false);

  const [companyName, setCompanyName] = useState('bynd-tracker');
  const [companyTagline, setCompanyTagline] = useState('The startup work operating system.');

  const [notifPrefs, setNotifPrefs] = useState({
    taskAssigned: true, deadlines: true, reportSubmitted: true,
    approvals: true, comments: true, mentions: true,
  });

  const [theme, setTheme] = useState('light');
  const [density, setDensity] = useState('comfortable');

  if (!currentUser) return null;
  const isCEO = currentUser.role === 'ceo';

  const saveProfile = async () => {
    await updateUser(currentUser.id, { name, designation });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const tabs = [
    { id: 'profile', label: 'My Profile' },
    ...(isCEO ? [{ id: 'company', label: 'Company Profile' }, { id: 'permissions', label: 'User Permissions' }] : []),
    { id: 'notifications', label: 'Notification Preferences' },
    ...(isCEO ? [{ id: 'workspace', label: 'Workspace Settings' }] : []),
    { id: 'appearance', label: 'Appearance' },
    { id: 'account', label: 'Account' },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500 mt-1">
          {isCEO ? 'Company-level settings and your personal preferences.' : 'Your personal settings.'}
        </p>
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      {tab === 'profile' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">My Profile</h2></CardHeader>
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-4">
              <Avatar initials={currentUser.avatar} size="xl" />
              <div className="text-sm">
                <p className="font-semibold text-slate-800">{currentUser.name}</p>
                <p className="text-slate-500">{currentUser.email}</p>
                <p className="text-xs text-slate-400 capitalize">{currentUser.role.replace('_', ' ')} · {currentUser.department}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Display name" value={name} onChange={e => setName(e.target.value)} />
              <Input label="Designation" value={designation} onChange={e => setDesignation(e.target.value)} />
            </div>
            <div className="flex items-center gap-3">
              <Button onClick={saveProfile}>Save changes</Button>
              {saved && <span className="flex items-center gap-1.5 text-sm text-emerald-600"><CheckCircle2 size={14} /> Saved</span>}
            </div>
          </div>
        </Card>
      )}

      {tab === 'company' && isCEO && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Company Profile</h2></CardHeader>
          <div className="p-5 space-y-4">
            <Input label="Product name" value={companyName} onChange={e => setCompanyName(e.target.value)} hint="Temporary branding — fully customizable." />
            <Textarea label="Company tagline" rows={2} value={companyTagline} onChange={e => setCompanyTagline(e.target.value)} />
            <div className="grid grid-cols-3 gap-4">
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-center">
                <p className="text-xl font-bold text-slate-800">{users.length}</p><p className="text-xs text-slate-400">Accounts</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-center">
                <p className="text-xl font-bold text-slate-800">{teams.length}</p><p className="text-xs text-slate-400">Teams</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-center">
                <p className="text-xl font-bold text-slate-800">{projects.length}</p><p className="text-xs text-slate-400">Projects</p>
              </div>
            </div>
            <Button onClick={() => { setSaved(true); setTimeout(() => setSaved(false), 1500); }}>Save company profile</Button>
          </div>
        </Card>
      )}

      {tab === 'permissions' && isCEO && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">User Permissions</h2></CardHeader>
          <div className="px-5 py-4 space-y-3">
            <p className="text-xs text-slate-400">Role matrix applied across the whole product:</p>
            {[
              { role: 'Cofounder / Super Admin', perms: 'Full access to every team, project, task, report and submission. Shared by the three cofounder accounts.' },
              { role: 'Team Lead', perms: `Full access to own department + cross-team projects they participate in. No access to other departments' private work.` },
              { role: 'Team Member', perms: 'Personal dashboard, own tasks, shared projects. Cannot modify cofounder/manager deadlines.' },
              { role: 'Cross-Team Collaborator', perms: 'Sees only the shared project — never the other department\'s dashboard.' },
            ].map(r => (
              <div key={r.role} className="flex items-start justify-between gap-4 border border-slate-100 rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{r.role}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{r.perms}</p>
                </div>
                <span className="px-2 py-1 bg-emerald-50 text-emerald-600 rounded-full text-xs font-medium whitespace-nowrap">Enforced</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'notifications' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Notification Preferences</h2></CardHeader>
          <div className="px-5 py-4 space-y-3">
            {[
              ['taskAssigned', 'New task assigned to me'],
              ['deadlines', 'Deadline reminders and changes'],
              ['reportSubmitted', 'Daily reports submitted (managers & CEO)'],
              ['approvals', 'Approvals and change requests on my reports'],
              ['comments', 'Comments on my tasks'],
              ['mentions', 'Mentions in project discussions'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center justify-between border border-slate-100 rounded-xl px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors">
                <span className="text-sm text-slate-700">{label}</span>
                <input
                  type="checkbox"
                  checked={(notifPrefs as any)[key]}
                  onChange={e => setNotifPrefs(prev => ({ ...prev, [key]: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>
            ))}
          </div>
        </Card>
      )}

      {tab === 'workspace' && isCEO && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Workspace Settings</h2></CardHeader>
          <div className="p-5 space-y-4">
            <Select label="Who can create cross-team projects" value="ceo" onChange={() => {}} options={[{ value: 'ceo', label: 'CEO only' }]} />
            <Select label="Daily report requirement" value="daily" onChange={() => {}} options={[{ value: 'daily', label: 'Required daily' }, { value: 'weekly', label: 'Weekly only' }]} />
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-xs text-slate-500 flex items-start gap-2">
              <Info size={13} className="mt-0.5 flex-shrink-0" />
              Current workspace: {teams.length} teams · {tasks.length} tasks · {reports.filter(r => !r.isDraft).length} submitted reports. Manage teams from the Workspace page.
            </div>
          </div>
        </Card>
      )}

      {tab === 'appearance' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Appearance</h2></CardHeader>
          <div className="p-5 space-y-4">
            <div>
              <label className="text-sm font-medium text-slate-700 mb-1.5 block">Theme</label>
              <div className="flex gap-2">
                {['light', 'dark (coming soon)', 'system'].map(t => (
                  <button key={t} onClick={() => setTheme(t)} className={cn('px-3 py-1.5 rounded-lg text-sm font-medium border transition-all',
                    theme === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200')}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700 mb-1.5 block">Layout density</label>
              <div className="flex gap-2">
                {['compact', 'comfortable', 'spacious'].map(dd => (
                  <button key={dd} onClick={() => setDensity(dd)} className={cn('px-3 py-1.5 rounded-lg text-sm font-medium border transition-all',
                    density === dd ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200')}>
                    {dd}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {tab === 'account' && (
        <Card>
          <CardHeader><h2 className="font-semibold text-slate-900">Account</h2></CardHeader>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><p className="text-xs text-slate-400 uppercase tracking-wide">Email</p><p className="font-medium text-slate-800">{currentUser.email}</p></div>
              <div><p className="text-xs text-slate-400 uppercase tracking-wide">Role</p><p className="font-medium text-slate-800 capitalize">{currentUser.role.replace('_', ' ')}</p></div>
            </div>
            <div className="border border-slate-100 rounded-xl px-4 py-3 text-xs text-slate-500">
              Accounts are created by signing up; passwords are stored only as scrypt hashes on the realtime server. Cofounder accounts share the prototype password <code className="font-mono bg-slate-100 px-1 rounded">demo123</code>.
            </div>
            <Button variant="danger" onClick={logout}>Sign out of this device</Button>
          </div>
        </Card>
      )}
    </div>
  );
};

export default SettingsPage;
