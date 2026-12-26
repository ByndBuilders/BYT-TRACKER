import type { TaskPriority, TaskStatus, ReviewStatus, Department } from '../types';

type ClassValue = string | number | null | undefined | false | Record<string, boolean | undefined | null> | ClassValue[];

/** Minimal class-name joiner (clsx-style) so we carry no extra dependency. */
export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  const walk = (v: ClassValue) => {
    if (!v) return;
    if (typeof v === 'string' || typeof v === 'number') { out.push(String(v)); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    for (const [k, on] of Object.entries(v as Record<string, unknown>)) if (on) out.push(k);
  };
  inputs.forEach(walk);
  return out.join(' ');
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(dateStr: string): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' at ' +
    date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(dateStr);
}

export function isOverdue(deadlineStr: string): boolean {
  return new Date(deadlineStr) < new Date() && deadlineStr !== '';
}

/** Estimated effort, stored in hours, shown the way a person would say it. */
export function formatEstimate(hours?: number | null): string {
  if (!hours || hours <= 0) return '—';
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes}m`;
  const whole = Math.round(hours * 10) / 10;
  return `${whole}h`;
}

export function daysUntil(deadlineStr: string): number {
  const deadline = new Date(deadlineStr);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  deadline.setHours(0, 0, 0, 0);
  return Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export const priorityConfig: Record<TaskPriority, { label: string; color: string; bg: string; dot: string }> = {
  low: { label: 'Low', color: 'text-slate-600', bg: 'bg-slate-100', dot: 'bg-slate-400' },
  medium: { label: 'Medium', color: 'text-blue-600', bg: 'bg-blue-50', dot: 'bg-blue-400' },
  high: { label: 'High', color: 'text-orange-600', bg: 'bg-orange-50', dot: 'bg-orange-400' },
  urgent: { label: 'Urgent', color: 'text-red-600', bg: 'bg-red-50', dot: 'bg-red-500' },
};

export const statusConfig: Record<TaskStatus, { label: string; color: string; bg: string }> = {
  backlog: { label: 'Backlog', color: 'text-slate-600', bg: 'bg-slate-100' },
  todo: { label: 'To Do', color: 'text-sky-700', bg: 'bg-sky-50' },
  in_progress: { label: 'In Progress', color: 'text-indigo-700', bg: 'bg-indigo-50' },
  in_review: { label: 'In Review', color: 'text-violet-700', bg: 'bg-violet-50' },
  completed: { label: 'Completed', color: 'text-emerald-700', bg: 'bg-emerald-50' },
};

export const reviewStatusConfig: Record<ReviewStatus, { label: string; color: string; bg: string }> = {
  pending: { label: 'Pending Review', color: 'text-amber-700', bg: 'bg-amber-50' },
  approved: { label: 'Approved', color: 'text-emerald-700', bg: 'bg-emerald-50' },
  changes_requested: { label: 'Changes Requested', color: 'text-red-700', bg: 'bg-red-50' },
};

export const departmentColors: Record<Department, { color: string; bg: string; light: string }> = {
  Development: { color: 'text-indigo-700', bg: 'bg-indigo-600', light: 'bg-indigo-50' },
  Marketing: { color: 'text-pink-700', bg: 'bg-pink-600', light: 'bg-pink-50' },
  Sales: { color: 'text-emerald-700', bg: 'bg-emerald-600', light: 'bg-emerald-50' },
  Design: { color: 'text-violet-700', bg: 'bg-violet-600', light: 'bg-violet-50' },
  Product: { color: 'text-orange-700', bg: 'bg-orange-600', light: 'bg-orange-50' },
  Operations: { color: 'text-slate-700', bg: 'bg-slate-600', light: 'bg-slate-100' },
};

export function getInitials(name: string): string {
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
}

export function generateId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}
