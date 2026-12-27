import React from 'react';
import { UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { cn } from '../../utils/helpers';
import type { Task, User } from '../../types';

/**
 * One dropdown that puts a person on a task, or takes them off it. Used where the work
 * is planned out before anyone owns it: a task created with a project starts unassigned
 * and gets its owner here.
 */
export const AssigneePicker: React.FC<{ task: Task; people: User[]; className?: string }> = ({ task, people, className }) => {
  const { updateTask } = useApp();
  const chosen = task.assigneeIds;
  const current = chosen.length === 1 ? chosen[0] : '';
  const label = chosen.length === 0
    ? 'Unassigned'
    : chosen.length === 1
      ? (people.find(u => u.id === chosen[0])?.name || 'Assigned')
      : `${chosen.length} assigned`;

  return (
    <div className={cn('relative', className)} onClick={e => e.stopPropagation()}>
      <select
        value={current}
        onChange={e => {
          const id = e.target.value;
          updateTask(task.id, { assigneeIds: id ? [id] : [] });
        }}
        title="Assign this task"
        className={cn('appearance-none text-xs rounded-full pl-6 pr-3 py-1 border cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-40 truncate',
          chosen.length ? 'bg-indigo-50 text-indigo-700 border-indigo-100' : 'bg-amber-50 text-amber-700 border-amber-200')}
      >
        <option value="">{chosen.length === 0 ? 'Unassigned' : 'Unassign'}</option>
        {people.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
      <UserPlus size={11} className={cn('absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none', chosen.length ? 'text-indigo-400' : 'text-amber-500')} />
      <span className="sr-only">{label}</span>
    </div>
  );
};

export default AssigneePicker;
