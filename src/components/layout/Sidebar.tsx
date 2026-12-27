import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, CheckSquare, Users, FolderKanban,
  FileText, ClipboardCheck, Calendar, BarChart2, Bell,
  Settings, LogOut, Building2, ChevronDown, ChevronRight,
  ListTodo, UserCircle, Eye, Layers, LifeBuoy
} from 'lucide-react';
import { cn } from '../../utils/helpers';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../ui/Avatar';
import { Wifi, WifiOff } from 'lucide-react';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  badge?: number;
}

export const Sidebar: React.FC<{ collapsed?: boolean }> = ({ collapsed }) => {
  const { currentUser, logout } = useAuth();
  const { getNotificationsForUser, teams, connected } = useApp();
  const navigate = useNavigate();
  const [teamsOpen, setTeamsOpen] = useState(false);

  if (!currentUser) return null;

  const unreadCount = getNotificationsForUser(currentUser.id).filter(n => !n.read).length;

  const isCEO = currentUser.role === 'ceo';
  const isLead = currentUser.role === 'team_lead';

  const ceoNav: NavItem[] = [
    { label: 'Overview', to: '/dashboard', icon: <LayoutDashboard size={18} /> },
    { label: 'My Tasks', to: '/my-tasks', icon: <CheckSquare size={18} /> },
    { label: 'All Tasks', to: '/tasks', icon: <ListTodo size={18} /> },
    { label: 'Projects', to: '/projects', icon: <FolderKanban size={18} /> },
    { label: 'Daily Updates', to: '/reports', icon: <FileText size={18} /> },
    { label: 'Work Reviews', to: '/reviews', icon: <ClipboardCheck size={18} /> },
    { label: 'Employees', to: '/employees', icon: <Users size={18} /> },
    { label: 'Calendar', to: '/calendar', icon: <Calendar size={18} /> },
    { label: 'Analytics', to: '/analytics', icon: <BarChart2 size={18} /> },
    { label: 'Requests', to: '/requests', icon: <LifeBuoy size={18} /> },
    { label: 'Notifications', to: '/notifications', icon: <Bell size={18} />, badge: unreadCount },
    { label: 'Workspace', to: '/workspace', icon: <Building2 size={18} /> },
    { label: 'Settings', to: '/settings', icon: <Settings size={18} /> },
  ];

  const leadNav: NavItem[] = [
    { label: 'Overview', to: '/dashboard', icon: <LayoutDashboard size={18} /> },
    { label: 'My Tasks', to: '/my-tasks', icon: <CheckSquare size={18} /> },
    { label: 'Team Tasks', to: '/tasks', icon: <ListTodo size={18} /> },
    { label: 'Team Projects', to: '/projects', icon: <FolderKanban size={18} /> },
    { label: 'Daily Updates', to: '/reports', icon: <FileText size={18} /> },
    { label: 'Work Reviews', to: '/reviews', icon: <ClipboardCheck size={18} /> },
    { label: 'Team Members', to: '/employees', icon: <Users size={18} /> },
    { label: 'Calendar', to: '/calendar', icon: <Calendar size={18} /> },
    { label: 'Analytics', to: '/analytics', icon: <BarChart2 size={18} /> },
    { label: 'Requests', to: '/requests', icon: <LifeBuoy size={18} /> },
    { label: 'Notifications', to: '/notifications', icon: <Bell size={18} />, badge: unreadCount },
    { label: 'Settings', to: '/settings', icon: <Settings size={18} /> },
  ];

  const employeeNav: NavItem[] = [
    { label: 'My Dashboard', to: '/dashboard', icon: <LayoutDashboard size={18} /> },
    { label: 'My Tasks', to: '/my-tasks', icon: <CheckSquare size={18} /> },
    { label: 'My Projects', to: '/projects', icon: <FolderKanban size={18} /> },
    { label: 'Daily Updates', to: '/submissions', icon: <FileText size={18} /> },
    { label: 'Calendar', to: '/calendar', icon: <Calendar size={18} /> },
    { label: 'Requests', to: '/requests', icon: <LifeBuoy size={18} /> },
    { label: 'Notifications', to: '/notifications', icon: <Bell size={18} />, badge: unreadCount },
    { label: 'Profile', to: '/profile', icon: <UserCircle size={18} /> },
    { label: 'Settings', to: '/settings', icon: <Settings size={18} /> },
  ];

  const navItems = isCEO ? ceoNav : isLead ? leadNav : employeeNav;

  return (
    <aside className={cn(
      'h-screen flex flex-col bg-white border-r border-slate-200 transition-all duration-200',
      collapsed ? 'w-16' : 'w-64'
    )}>
      {/* Logo */}
      <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
        <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center flex-shrink-0">
          <Layers size={15} className="text-white" />
        </div>
        {!collapsed && <span className="font-bold text-slate-900 text-base tracking-tight">byt tracker</span>}
        {!collapsed && (
          <span className="ml-auto flex items-center gap-1 text-[10px] font-medium" title={connected ? 'Realtime connected' : 'Realtime reconnecting…'}>
            {connected ? <Wifi size={12} className="text-emerald-500" /> : <WifiOff size={12} className="text-amber-500" />}
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {navItems.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/dashboard'}
            className={({ isActive }) => cn(
              'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-100',
              isActive
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            )}
          >
            <span className="flex-shrink-0">{item.icon}</span>
            {!collapsed && (
              <>
                <span className="flex-1">{item.label}</span>
                {item.badge ? (
                  <span className="px-1.5 py-0.5 bg-indigo-600 text-white text-xs rounded-full">{item.badge}</span>
                ) : null}
              </>
            )}
          </NavLink>
        ))}

        {/* Teams section - CEO only */}
        {isCEO && !collapsed && (
          <div className="mt-3">
            <button
              onClick={() => setTeamsOpen(v => !v)}
              className="flex items-center gap-2 w-full px-3 py-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider hover:text-slate-600 transition-colors"
            >
              {teamsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              Teams ({teams.length})
            </button>
            {teamsOpen && (
              <div className="space-y-0.5 mt-1">
                {teams.length === 0 && (
                  <p className="px-3 py-2 pl-7 text-xs text-slate-400">No teams yet — create one under Workspace.</p>
                )}
                {teams.map(team => (
                  <NavLink
                    key={team.id}
                    to={`/team/${encodeURIComponent(team.name.toLowerCase())}`}
                    className={({ isActive }) => cn(
                      'flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm font-medium transition-all pl-7',
                      isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                    )}
                  >
                    <Eye size={14} />
                    {team.name}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* User profile */}
      <div className="px-3 py-3 border-t border-slate-100">
        <div className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-slate-50 transition-colors">
          <Avatar initials={currentUser.avatar} size="sm" name={currentUser.name} />
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">{currentUser.name}</p>
              <p className="text-xs text-slate-500 truncate">{currentUser.designation}</p>
            </div>
          )}
          {!collapsed && (
            <button onClick={() => { logout(); navigate('/login'); }} title="Logout" className="text-slate-400 hover:text-slate-600">
              <LogOut size={16} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
