import React from 'react';
import { useParams, Navigate } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { canAccessTeamDashboard } from '../utils/permissions';
import TeamWorkspace from '../components/teams/TeamWorkspace';

const TeamDashboardPage: React.FC = () => {
  const { department: rawParam } = useParams<{ department: string }>();
  const department = rawParam ? decodeURIComponent(rawParam) : undefined;
  const { currentUser } = useAuth();
  const { teams } = useApp();

  if (!currentUser) return null;

  const matchedTeam = teams.find(t => t.name.toLowerCase() === department?.toLowerCase());

  // Unknown workspace names have no dashboard
  if (!matchedTeam) {
    if (currentUser.role === 'ceo') {
      return (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <ShieldOff size={40} className="text-slate-300 mb-4" />
          <h1 className="text-xl font-bold text-slate-900">No workspace named "{department}"</h1>
          <p className="text-sm text-slate-500 mt-2 max-w-md">
            Create the team from Workspace Management, then its private dashboard will appear here.
          </p>
        </div>
      );
    }
    return <Navigate to="/dashboard" replace />;
  }

  const dept = matchedTeam.name;

  // Privacy gate: employees/leads can only open their own department's workspace
  if (!canAccessTeamDashboard(currentUser, dept)) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="w-14 h-14 bg-red-50 rounded-2xl flex items-center justify-center mb-4">
          <ShieldOff size={26} className="text-red-500" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Access restricted</h1>
        <p className="text-sm text-slate-500 mt-2 max-w-md">
          You don't have permission to view the {dept} workspace. Department dashboards are private
          to their own members. If you need access to a shared project, ask your manager to add you as a collaborator.
        </p>
        <p className="text-xs text-slate-400 mt-4">Your department: <strong>{currentUser.department}</strong></p>
      </div>
    );
  }

  return <TeamWorkspace department={dept} />;
};

export default TeamDashboardPage;
