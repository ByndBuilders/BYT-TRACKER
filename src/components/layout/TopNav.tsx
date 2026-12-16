import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Search, Plus, ChevronDown, X, Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../ui/Avatar';
import { timeAgo } from '../../utils/helpers';
import type { Task, Project, User } from '../../types';
import TaskCreateModal from '../tasks/TaskCreateModal';

export const TopNav: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const { getNotificationsForUser, markAllNotificationsRead, markNotificationRead, tasks, projects, users } = useApp();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const notifications = currentUser ? getNotificationsForUser(currentUser.id) : [];
  const unreadCount = notifications.filter(n => !n.read).length;

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Search results
  const searchResults = searchQuery.length > 1 ? (() => {
    const q = searchQuery.toLowerCase();
    const matchedTasks = tasks
      .filter(t => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))
      .slice(0, 4)
      .map(t => ({ type: 'task' as const, item: t as Task }));
    const matchedProjects = projects
      .filter(p => p.title.toLowerCase().includes(q))
      .slice(0, 3)
      .map(p => ({ type: 'project' as const, item: p as Project }));
    const matchedUsers = users
      .filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 3)
      .map(u => ({ type: 'user' as const, item: u as User }));
    return [...matchedTasks, ...matchedProjects, ...matchedUsers];
  })() : [];

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  if (!currentUser) return null;

  return (
    <>
      <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-6 flex-shrink-0">
        {/* Date */}
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Clock size={14} />
          <span>{today}</span>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-2">
          {/* Global Search */}
          <div ref={searchRef} className="relative">
            <button
              onClick={() => { setSearchOpen(v => !v); setSearchQuery(''); }}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-500 hover:bg-slate-100 transition-colors"
            >
              <Search size={14} />
              <span>Search...</span>
              <span className="text-xs text-slate-400 ml-2">⌘K</span>
            </button>
            {searchOpen && (
              <div className="absolute right-0 top-10 w-96 bg-white rounded-xl shadow-xl border border-slate-200 z-50">
                <div className="p-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Search size={15} className="text-slate-400" />
                    <input
                      autoFocus
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search tasks, projects, people..."
                      className="flex-1 text-sm outline-none text-slate-900 placeholder-slate-400"
                    />
                    {searchQuery && <button onClick={() => setSearchQuery('')}><X size={14} className="text-slate-400" /></button>}
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {searchResults.length === 0 && searchQuery.length > 1 && (
                    <p className="text-sm text-slate-400 text-center py-6">No results for "{searchQuery}"</p>
                  )}
                  {searchResults.length === 0 && searchQuery.length <= 1 && (
                    <p className="text-sm text-slate-400 text-center py-6">Start typing to search...</p>
                  )}
                  {searchResults.map((result, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
                      onClick={() => {
                        setSearchOpen(false);
                        if (result.type === 'task') navigate(`/tasks/${(result.item as Task).id}`);
                        else if (result.type === 'project') navigate(`/projects/${(result.item as Project).id}`);
                        else if (result.type === 'user') navigate(`/employees/${(result.item as User).id}`);
                      }}
                    >
                      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                        result.type === 'task' ? 'bg-indigo-50 text-indigo-600' :
                        result.type === 'project' ? 'bg-violet-50 text-violet-600' : 'bg-slate-100 text-slate-600'
                      }`}>{result.type}</span>
                      <span className="text-sm text-slate-900 truncate">
                        {result.type === 'user' ? (result.item as User).name :
                         result.type === 'task' ? (result.item as Task).title :
                         (result.item as Project).title}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Add */}
          {(currentUser.role === 'ceo' || currentUser.role === 'team_lead') && (
            <button
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm"
            >
              <Plus size={15} />
              <span>New</span>
            </button>
          )}

          {/* Notifications */}
          <div ref={notifRef} className="relative">
            <button
              onClick={() => setNotifOpen(v => !v)}
              className="relative p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-bold">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 top-10 w-80 bg-white rounded-xl shadow-xl border border-slate-200 z-50">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
                  {unreadCount > 0 && (
                    <button onClick={() => markAllNotificationsRead(currentUser.id)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
                  {notifications.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">You're all caught up!</p>
                  ) : notifications.slice(0, 8).map(n => (
                    <div
                      key={n.id}
                      onClick={() => { markNotificationRead(n.id); setNotifOpen(false); if (n.relatedType) navigate(`/${n.relatedType === 'report' ? 'reviews' : n.relatedType === 'task' ? 'tasks' : 'projects'}/${n.relatedId}`); }}
                      className={`px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors ${!n.read ? 'bg-indigo-50/40' : ''}`}
                    >
                      <div className="flex items-start gap-2">
                        {!n.read && <div className="w-2 h-2 bg-indigo-500 rounded-full mt-1.5 flex-shrink-0" />}
                        <div className={!n.read ? '' : 'pl-4'}>
                          <p className="text-sm font-medium text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                          <p className="text-xs text-slate-400 mt-1">{timeAgo(n.createdAt)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="p-2 border-t border-slate-100">
                  <button onClick={() => { navigate('/notifications'); setNotifOpen(false); }} className="w-full text-xs text-indigo-600 py-1.5 hover:bg-indigo-50 rounded-lg transition-colors font-medium">
                    View all notifications
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Profile */}
          <div ref={profileRef} className="relative">
            <button
              onClick={() => setProfileOpen(v => !v)}
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <Avatar initials={currentUser.avatar} size="sm" />
              <ChevronDown size={14} className="text-slate-400" />
            </button>
            {profileOpen && (
              <div className="absolute right-0 top-10 w-52 bg-white rounded-xl shadow-xl border border-slate-200 z-50 py-1">
                <div className="px-4 py-3 border-b border-slate-100">
                  <p className="text-sm font-semibold text-slate-900">{currentUser.name}</p>
                  <p className="text-xs text-slate-500">{currentUser.email}</p>
                  <span className="inline-block mt-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 text-xs rounded-full font-medium capitalize">{currentUser.role.replace('_', ' ')}</span>
                </div>
                <div className="py-1">
                  <button onClick={() => { navigate('/profile'); setProfileOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors">My Profile</button>
                  <button onClick={() => { navigate('/settings'); setProfileOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors">Settings</button>
                  <hr className="my-1 border-slate-100" />
                  <button onClick={() => { logout(); navigate('/login'); }} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors">Log out</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
};
