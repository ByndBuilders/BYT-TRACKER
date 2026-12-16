import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User } from '../types';
import { api, getToken, setToken } from '../lib/api';
import { useApp } from './AppContext';

interface AuthResult { success: boolean; error?: string }

export interface SignupInput {
  name: string; email: string; password: string;
  department: string; designation: string; role: 'employee' | 'team_lead';
}

interface AuthContextValue {
  currentUser: User | null;
  login: (email: string, password: string) => Promise<AuthResult>;
  signup: (input: SignupInput) => Promise<AuthResult>;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  currentUser: null,
  login: async () => ({ success: false }),
  signup: async () => ({ success: false }),
  logout: () => {},
  isLoading: true,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { applySnapshot, clearLocal } = useApp();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore session from stored token
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getToken()) { setIsLoading(false); return; }
      try {
        const res = await api<{ user: User; snapshot: any }>('/api/me');
        if (cancelled) return;
        setCurrentUser(res.user);
        applySnapshot(res.snapshot);
      } catch {
        setToken(null);
        setCurrentUser(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    try {
      const res = await api<{ token: string; user: User; snapshot: any }>('/api/auth/login', {
        method: 'POST', body: { email, password },
      });
      setToken(res.token);
      setCurrentUser(res.user);
      applySnapshot(res.snapshot);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Sign-in failed.' };
    }
  }, []);

  const signup = useCallback(async (input: SignupInput): Promise<AuthResult> => {
    try {
      const res = await api<{ token: string; user: User; snapshot: any }>('/api/auth/signup', {
        method: 'POST', body: input,
      });
      setToken(res.token);
      setCurrentUser(res.user);
      applySnapshot(res.snapshot);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Sign-up failed.' };
    }
  }, []);

  const logout = useCallback(() => {
    api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    setToken(null);
    setCurrentUser(null);
    clearLocal();
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, login, signup, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
