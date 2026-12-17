import React, { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useToast } from './ui/Toast';
import { subscribeRealtime } from '../lib/api';

/**
 * Keeps every signed-in client in sync.
 * - Server mode: SSE snapshot + notification push.
 * - Local mode: storage event + window focus re-hydrate.
 */
export const RealtimeBridge: React.FC = () => {
  const { currentUser } = useAuth();
  const { hydrate, setConnected } = useApp();
  const { toast } = useToast();

  useEffect(() => {
    if (!currentUser) return;
    setConnected(true);
    hydrate();

    const close = subscribeRealtime({
      onSnapshot: () => {
        setConnected(true);
        hydrate();
      },
      onNotification: payload => {
        setConnected(true);
        if (payload?.userId === currentUser.id) {
          toast(
            payload.notification?.title || 'New activity',
            payload.notification?.message,
            'notification',
          );
          // Refresh so notification badge updates immediately
          hydrate();
        }
      },
      onDown: () => setConnected(false),
    });

    return () => { close(); setConnected(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  return null;
};

export default RealtimeBridge;
