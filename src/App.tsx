import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { ToastProvider } from './components/ui/Toast';
import RealtimeBridge from './components/RealtimeBridge';
import { registerProjects } from './utils/permissions';
import { Sidebar } from './components/layout/Sidebar';
import { TopNav } from './components/layout/TopNav';

import Login from './pages/Login';
import DashboardPage from './pages/DashboardPage';
import MyTasksPage from './pages/MyTasksPage';
import TasksPage from './pages/TasksPage';
import TaskDetailPage from './pages/TaskDetailPage';
import TeamDashboardPage from './pages/TeamDashboardPage';
import ProjectsPage from './pages/ProjectsPage';
import ProjectDetailPage from './pages/ProjectDetailPage';
import ReportsPage from './pages/ReportsPage';
import SubmissionsPage from './pages/SubmissionsPage';
import ReviewsPage from './pages/ReviewsPage';
import EmployeesPage from './pages/EmployeesPage';
import EmployeeProfilePage from './pages/EmployeeProfilePage';
import CalendarPage from './pages/CalendarPage';
import AnalyticsPage from './pages/AnalyticsPage';
import NotificationsPage from './pages/NotificationsPage';
import WorkspacePage from './pages/WorkspacePage';
import RequestsPage from './pages/RequestsPage';
import SettingsPage from './pages/SettingsPage';
import ProfilePage from './pages/ProfilePage';

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-500">Loading workspace…</p>
        </div>
      </div>
    );
  }
  if (!currentUser) return <Navigate to="/login" state={{ from: location }} replace />;
  return <>{children}</>;
};

/** Role gate: only allow listed roles */
const RequireRole: React.FC<{ roles: string[]; children: React.ReactNode }> = ({ roles, children }) => {
  const { currentUser, isLoading } = useAuth();
  // Wait for the session to load before deciding. This gate sits outside RequireAuth, so on a
  // refresh or a direct link the user was briefly null and every gated page bounced to the
  // dashboard even for a cofounder.
  if (isLoading) return null;
  if (!currentUser || !roles.includes(currentUser.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex h-screen overflow-hidden bg-slate-50">
    <Sidebar />
    <div className="flex-1 flex flex-col min-w-0">
      <TopNav />
      <main className="flex-1 overflow-y-auto">
        <div className="p-6 lg:p-8 max-w-[1600px] mx-auto animate-fade-in">{children}</div>
      </main>
    </div>
  </div>
);

/** Keeps the permissions module in sync with live project data */
const PermissionsBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { projects } = useApp();
  React.useEffect(() => { registerProjects(projects); }, [projects]);
  return <>{children}</>;
};

const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <RequireAuth>
    <PermissionsBridge>
      <AppLayout>
        <RealtimeBridge />
        {children}
      </AppLayout>
    </PermissionsBridge>
  </RequireAuth>
);

const AppRoutes: React.FC = () => (
  <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/dashboard" element={<Page><DashboardPage /></Page>} />
    <Route path="/my-tasks" element={<Page><MyTasksPage /></Page>} />
    <Route path="/tasks" element={<Page><TasksPage /></Page>} />
    <Route path="/tasks/:taskId" element={<Page><TaskDetailPage /></Page>} />
    <Route path="/team/:department" element={<Page><TeamDashboardPage /></Page>} />
    <Route path="/projects" element={<Page><ProjectsPage /></Page>} />
    <Route path="/projects/:projectId" element={<Page><ProjectDetailPage /></Page>} />
    <Route path="/reports" element={<Page><ReportsPage /></Page>} />
    <Route path="/submissions" element={<Page><SubmissionsPage /></Page>} />
    <Route path="/reviews" element={
      <RequireRole roles={['ceo', 'team_lead']}>
        <Page><ReviewsPage /></Page>
      </RequireRole>
    } />
    <Route path="/employees" element={<Page><EmployeesPage /></Page>} />
    <Route path="/employees/:userId" element={<Page><EmployeeProfilePage /></Page>} />
    <Route path="/calendar" element={<Page><CalendarPage /></Page>} />
    <Route path="/analytics" element={
      <RequireRole roles={['ceo', 'team_lead']}>
        <Page><AnalyticsPage /></Page>
      </RequireRole>
    } />
    <Route path="/requests" element={<Page><RequestsPage /></Page>} />
    <Route path="/notifications" element={<Page><NotificationsPage /></Page>} />
    <Route path="/workspace" element={
      <RequireRole roles={['ceo']}>
        <Page><WorkspacePage /></Page>
      </RequireRole>
    } />
    <Route path="/settings" element={<Page><SettingsPage /></Page>} />
    <Route path="/profile" element={<Page><ProfilePage /></Page>} />
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>
);

const App: React.FC = () => (
  <BrowserRouter>
    <ToastProvider>
      <AppProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </AppProvider>
    </ToastProvider>
  </BrowserRouter>
);

export default App;
