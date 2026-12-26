import React from 'react';
import { useAuth } from '../context/AuthContext';
import CEOOverview from '../components/dashboard/CEOOverview';
import EmployeeDashboard from '../components/dashboard/EmployeeDashboard';
import TeamWorkspace from '../components/teams/TeamWorkspace';

const DashboardPage: React.FC = () => {
  const { currentUser } = useAuth();
  if (!currentUser) return null;

  if (currentUser.role === 'ceo') return <CEOOverview />;
  if (currentUser.role === 'team_lead') return <TeamWorkspace department={currentUser.department} isDashboard />;
  return <EmployeeDashboard />;
};

export default DashboardPage;
