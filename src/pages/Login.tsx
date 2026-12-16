import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, Mail, Lock, Eye, EyeOff, CheckCircle2, AlertCircle, UserPlus, LogIn, Building2, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/Button';
import { cn } from '../utils/helpers';

const Login: React.FC = () => {
  const { login, signup } = useAuth();
  const { teams } = useApp();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // signup fields
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState(teams[0]?.name || '');
  const [role, setRole] = useState<'employee' | 'team_lead'>('employee');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // forgot password
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);

  const [serverDown, setServerDown] = useState(false);

  const doLogin = async () => {
    setLoading(true); setError(''); setServerDown(false);
    const res = await login(email.trim(), password);
    setLoading(false);
    if (res.success) navigate('/dashboard');
    else { setError(res.error || 'Sign-in failed.'); if ((res.error || '').includes('Cannot reach')) setServerDown(true); }
  };

  const doSignup = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Your name is required.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = 'Enter a valid email.';
    if (password.length < 6) errs.password = 'Use at least 6 characters.';
    if (password !== confirmPassword) errs.confirm = 'Passwords do not match.';
    if (!designation.trim()) errs.designation = 'Your role/designation is required.';
    if (!department.trim()) errs.department = 'Pick or type your team.';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true); setError('');
    const res = await signup({
      name: name.trim(), email: email.trim(), password,
      department: department.trim(), designation: designation.trim(), role,
    });
    setLoading(false);
    if (res.success) navigate('/dashboard');
    else { setError(res.error || 'Sign-up failed.'); if ((res.error || '').includes('Cannot reach')) setServerDown(true); }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left panel — branding */}
      <div className="hidden lg:flex w-[42%] bg-slate-900 flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.06]" style={{
          backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }} />
        <div className="relative flex items-center gap-3">
          <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center">
            <Layers size={18} className="text-white" />
          </div>
          <span className="text-white font-bold text-lg tracking-tight">bynd-tracker</span>
        </div>
        <div className="relative">
          <h1 className="text-3xl font-bold text-white leading-tight max-w-md">
            The realtime operating system for your startup's daily work.
          </h1>
          <p className="text-slate-400 mt-4 max-w-md text-sm leading-relaxed">
            Create your account, join your team's workspace, submit daily work updates with evidence,
            and stay in sync with live notifications across the company.
          </p>
          <div className="mt-10 space-y-3">
            {[
              'Realtime sync — everyone sees updates the moment they happen',
              'Daily work reports with screenshots, docs & links',
              'Cross-team collaboration with strict privacy controls',
            ].map(line => (
              <div key={line} className="flex items-start gap-3 text-sm text-slate-300">
                <CheckCircle2 size={16} className="text-indigo-400 mt-0.5 flex-shrink-0" />
                {line}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-slate-500">Realtime prototype • Node server + live updates • Accounts are created by signing up</p>
      </div>

      {/* Right panel — forms */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8 justify-center">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center">
              <Layers size={18} className="text-white" />
            </div>
            <span className="font-bold text-slate-900 text-lg">bynd-tracker</span>
          </div>

          {/* Mode switch */}
          <div className="flex gap-1 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              onClick={() => { setMode('signin'); setError(''); }}
              className={cn('flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all',
                mode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}
            >
              <LogIn size={14} /> Sign in
            </button>
            <button
              onClick={() => { setMode('signup'); setError(''); }}
              className={cn('flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all',
                mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}
            >
              <UserPlus size={14} /> Create account
            </button>
          </div>

          {error && (
            <div className={cn('mb-4 flex items-start gap-2 px-3.5 py-2.5 border rounded-lg text-sm animate-fade-in',
              serverDown ? 'bg-amber-50 border-amber-100 text-amber-700' : 'bg-red-50 border-red-100 text-red-700')}>
              {serverDown ? <WifiOff size={16} className="mt-0.5 flex-shrink-0" /> : <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />}
              {error}
            </div>
          )}

          {mode === 'signin' && !forgotOpen && (
            <form className="space-y-4" onSubmit={e => { e.preventDefault(); doLogin(); }}>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-700">Email address</label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@startup.com"
                    className="w-full border border-slate-200 rounded-lg pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-700">Password</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full border border-slate-200 rounded-lg pl-10 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                  />
                  <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => setForgotOpen(true)} className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                  Forgot password?
                </button>
              </div>
              <Button type="submit" loading={loading} className="w-full justify-center py-2.5">
                {loading ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>
          )}

          {mode === 'signin' && forgotOpen && (
            <div className="space-y-4">
              {forgotSent ? (
                <div className="text-center py-6">
                  <CheckCircle2 size={36} className="text-emerald-500 mx-auto mb-3" />
                  <p className="text-sm text-slate-600">
                    If an account exists for <strong>{forgotEmail}</strong>, a reset link would be sent.
                    In this prototype, ask a cofounder to reset your password.
                  </p>
                  <Button variant="secondary" className="mt-4" onClick={() => { setForgotOpen(false); setForgotSent(false); }}>
                    Back to sign in
                  </Button>
                </div>
              ) : (
                <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (forgotEmail.trim()) setForgotSent(true); }}>
                  <h3 className="font-semibold text-slate-900">Reset your password</h3>
                  <p className="text-sm text-slate-500">Enter your email and we'll send a reset link.</p>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      value={forgotEmail}
                      onChange={e => setForgotEmail(e.target.value)}
                      placeholder="you@startup.com"
                      className="w-full border border-slate-200 rounded-lg pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="flex gap-3">
                    <Button variant="secondary" type="button" onClick={() => setForgotOpen(false)}>Back</Button>
                    <Button type="submit">Send reset link</Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {mode === 'signup' && (
            <form className="space-y-4" onSubmit={e => { e.preventDefault(); doSignup(); }}>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-700">Full name</label>
                <input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g., Priya Nair"
                  className={cn('w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500', fieldErrors.name ? 'border-red-300' : 'border-slate-200')}
                />
                {fieldErrors.name && <p className="text-xs text-red-600">{fieldErrors.name}</p>}
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-700">Work email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@startup.com"
                  className={cn('w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500', fieldErrors.email ? 'border-red-300' : 'border-slate-200')}
                />
                {fieldErrors.email && <p className="text-xs text-red-600">{fieldErrors.email}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-medium text-slate-700">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className={cn('w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500', fieldErrors.password ? 'border-red-300' : 'border-slate-200')}
                  />
                  {fieldErrors.password && <p className="text-xs text-red-600">{fieldErrors.password}</p>}
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-medium text-slate-700">Confirm password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className={cn('w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500', fieldErrors.confirm ? 'border-red-300' : 'border-slate-200')}
                  />
                  {fieldErrors.confirm && <p className="text-xs text-red-600">{fieldErrors.confirm}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-medium text-slate-700">Team / department</label>
                  {teams.length > 0 ? (
                    <select
                      value={department}
                      onChange={e => setDepartment(e.target.value)}
                      className={cn('w-full border rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500', fieldErrors.department ? 'border-red-300' : 'border-slate-200')}
                    >
                      <option value="">Select your team</option>
                      {teams.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
                    </select>
                  ) : (
                    <div className="relative">
                      <Building2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        value={department}
                        onChange={e => setDepartment(e.target.value)}
                        placeholder="e.g., Development"
                        className="w-full border border-slate-200 rounded-lg pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}
                  {fieldErrors.department && <p className="text-xs text-red-600">{fieldErrors.department}</p>}
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-medium text-slate-700">Designation</label>
                  <input
                    value={designation}
                    onChange={e => setDesignation(e.target.value)}
                    placeholder="e.g., Frontend Engineer"
                    className={cn('w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500', fieldErrors.designation ? 'border-red-300' : 'border-slate-200')}
                  />
                  {fieldErrors.designation && <p className="text-xs text-red-600">{fieldErrors.designation}</p>}
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-slate-700">Account type</label>
                <div className="flex gap-2">
                  {([['employee', 'Team Member'], ['team_lead', 'Team Lead']] as const).map(([v, label]) => (
                    <button key={v} type="button" onClick={() => setRole(v)}
                      className={cn('flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-all',
                        role === v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300')}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-400">Cofounder (super admin) accounts are pre-provisioned.</p>
              </div>
              <Button type="submit" loading={loading} className="w-full justify-center py-2.5">
                {loading ? 'Creating account…' : 'Create account & sign in'}
              </Button>
              <p className="text-xs text-slate-400 text-center">
                By signing up you'll get your own dashboard, tasks and daily reporting — visible to your team lead and cofounders.
              </p>
            </form>
          )}

          {/* Signup guidance only — credentials are not displayed */}
        </div>
      </div>
    </div>
  );
};

export default Login;
