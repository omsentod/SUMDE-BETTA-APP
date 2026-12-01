'use client';

import { useEffect, useRef } from 'react';

/**
 * Subscribes the current internal user to their per-user Ably channel (`user:<id>`)
 * and triggers `onSync(payload)` whenever a `tasks:sync` or relevant `notification`
 * event arrives (with lightweight debounce). Gracefully no-ops if Ably is unconfigured.
 */
export default function useTasksRealtime({ userId, enabled = true, onSync }) {
  const onSyncRef = useRef(onSync);
  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let cancelled = false;
    let client = null;
    let channel = null;
    let debounceTimer = null;

    const triggerSync = (payload) => {
      if (cancelled) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled) {
          onSyncRef.current?.(payload);
        }
      }, 150);
    };

    async function setupAbly() {
      try {
        const statusRes = await fetch('/api/ably/status');
        if (!statusRes.ok || cancelled) return;
        const { enabled: ablyEnabled } = await statusRes.json();
        if (!ablyEnabled || cancelled) return;

        const Ably = await import('ably');
        if (cancelled) return;

        client = new Ably.Realtime({ authUrl: '/api/ably/auth', authMethod: 'GET' });
        client.connection.on(['failed', 'suspended', 'disconnected', 'closed'], () => {});

        if (cancelled) {
          try { client.close(); } catch {}
          return;
        }

        channel = client.channels.get(`user:${userId}`);
        channel
          .subscribe('tasks:sync', (msg) => {
            triggerSync(msg?.data || { domain: 'all' });
          })
          .catch(() => {});
        channel
          .subscribe('notification', () => {
            triggerSync({ domain: 'tasks', action: 'notification' });
          })
          .catch(() => {});
      } catch {
        // Silent fallback to polling when Ably is unavailable
      }
    }

    setupAbly();

    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (channel) {
        try { channel.unsubscribe(); } catch {}
      }
      if (client) {
        try { client.close(); } catch {}
      }
    };
  }, [userId, enabled]);
}
