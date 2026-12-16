import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn } from '../../utils/helpers';

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg?: string;
  change?: { value: number; label: string };
  className?: string;
  onClick?: () => void;
}

export const StatsCard: React.FC<StatsCardProps> = ({ title, value, icon, iconBg = 'bg-indigo-50', change, className, onClick }) => (
  <div
    className={cn(
      'bg-white rounded-xl border border-slate-200 shadow-sm p-5',
      onClick && 'cursor-pointer hover:shadow-md hover:border-slate-300 transition-all duration-150',
      className
    )}
    onClick={onClick}
  >
    <div className="flex items-start justify-between">
      <div>
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{value}</p>
        {change && (
          <div className={cn('flex items-center gap-1 mt-1 text-xs font-medium', change.value >= 0 ? 'text-emerald-600' : 'text-red-500')}>
            {change.value >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {Math.abs(change.value)}% {change.label}
          </div>
        )}
      </div>
      <div className={cn('p-2.5 rounded-xl', iconBg)}>
        {icon}
      </div>
    </div>
  </div>
);
