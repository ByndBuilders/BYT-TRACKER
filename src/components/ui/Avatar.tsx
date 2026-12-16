import React from 'react';
import { cn } from '../../utils/helpers';

const colors = [
  'bg-indigo-500', 'bg-violet-500', 'bg-pink-500', 'bg-rose-500',
  'bg-orange-500', 'bg-amber-500', 'bg-emerald-500', 'bg-teal-500',
  'bg-cyan-500', 'bg-sky-500', 'bg-blue-500', 'bg-purple-500',
];

function colorForInitials(initials: string): string {
  let hash = 0;
  for (let i = 0; i < initials.length; i++) hash = initials.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

interface AvatarProps {
  initials: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  name?: string;
}

const sizes = {
  xs: 'w-6 h-6 text-xs',
  sm: 'w-7 h-7 text-xs',
  md: 'w-8 h-8 text-sm',
  lg: 'w-10 h-10 text-sm',
  xl: 'w-12 h-12 text-base',
};

export const Avatar: React.FC<AvatarProps> = ({ initials, size = 'md', className, name }) => (
  <div
    title={name}
    className={cn(
      'rounded-full flex items-center justify-center font-semibold text-white flex-shrink-0',
      colorForInitials(initials),
      sizes[size],
      className
    )}
  >
    {initials.slice(0, 2)}
  </div>
);
