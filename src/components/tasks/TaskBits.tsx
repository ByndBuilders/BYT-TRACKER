import React from 'react';
import { cn, priorityConfig, statusConfig } from '../../utils/helpers';
import type { TaskPriority, TaskStatus, ReviewStatus } from '../../types';
import { reviewStatusConfig } from '../../utils/helpers';

export const PriorityBadge: React.FC<{ priority: TaskPriority }> = ({ priority }) => {
  const c = priorityConfig[priority];
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium', c.bg, c.color)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', c.dot)} />
      {c.label}
    </span>
  );
};

export const StatusBadge: React.FC<{ status: TaskStatus }> = ({ status }) => {
  const c = statusConfig[status];
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium', c.bg, c.color)}>
      {c.label}
    </span>
  );
};

export const ReviewStatusBadge: React.FC<{ status: ReviewStatus }> = ({ status }) => {
  const c = reviewStatusConfig[status];
  return (
    <span className={cn('inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium', c.bg, c.color)}>
      {c.label}
    </span>
  );
};

export const DeptBadge: React.FC<{ dept: string }> = ({ dept }) => (
  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
    {dept}
  </span>
);

export const OverdueBadge: React.FC = () => (
  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-600 border border-red-100">
    Overdue
  </span>
);
