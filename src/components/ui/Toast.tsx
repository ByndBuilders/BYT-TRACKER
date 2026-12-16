import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { CheckCircle2, Bell, AlertTriangle } from 'lucide-react';
import { cn } from '../../utils/helpers';

interface Toast {
  id: number;
  title: string;
  message?: string;
  kind: 'info' | 'notification';
}

interface ToastContextValue {
  toast: (title: string, message?: string, kind?: 'info' | 'notification') => void;
}

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const toast = useCallback((title: string, message?: string, kind: 'info' | 'notification' = 'info') => {
    const id = nextId.current++;
    setToasts(prev => [...prev.slice(-3), { id, title, message, kind }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 w-80">
        {toasts.map(t => (
          <div
            key={t.id}
            className="bg-white border border-slate-200 shadow-lg rounded-xl px-4 py-3 animate-slide-in flex items-start gap-3"
          >
            {t.kind === 'notification'
              ? <Bell size={16} className="text-indigo-500 mt-0.5 flex-shrink-0" />
              : <CheckCircle2 size={16} className="text-emerald-500 mt-0.5 flex-shrink-0" />}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.message && <p className="text-xs text-slate-500 mt-0.5 line-clamp-3">{t.message}</p>}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
