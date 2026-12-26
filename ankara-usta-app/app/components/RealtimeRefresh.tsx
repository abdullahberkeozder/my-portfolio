'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '../lib/supabase/browser';

export type RealtimeSubscription = { table: string; filter?: string };
export type ConnectionState = 'connecting' | 'live' | 'degraded' | 'unavailable';

export default function RealtimeRefresh({
  channelName,
  subscriptions,
  label = 'Canlı güncellemeler',
  reconcileIntervalMs,
}: {
  channelName: string;
  subscriptions: RealtimeSubscription[];
  label?: string;
  reconcileIntervalMs?: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<ConnectionState>('connecting');
  const [reconnectCount, setReconnectCount] = useState(0);
  const subscriptionsKey = JSON.stringify(subscriptions);

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    function catchUp() {
      if (disposed || refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        if (!disposed) router.refresh();
      }, 300);
    }

    function onVisible() {
      if (document.visibilityState === 'visible') catchUp();
    }

    function onOffline() {
      if (disposed) return;
      setState('unavailable');
    }

    function onOnline() {
      if (disposed) return;
      setState('connecting');
      setReconnectCount(count => count + 1);
      catchUp();
    }

    // A subscribed socket can still miss an individual update. Keep the
    // visible job room aligned with its authenticated server snapshot.
    const reconcileTimer = reconcileIntervalMs === undefined ? undefined : setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible') catchUp();
    }, reconcileIntervalMs);

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', catchUp);
    document.addEventListener('visibilitychange', onVisible);

    function cleanup() {
      disposed = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      if (reconcileTimer !== undefined) clearInterval(reconcileTimer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', catchUp);
      document.removeEventListener('visibilitychange', onVisible);
    }

    try {
      const supabase = createSupabaseBrowserClient();
      let channel = supabase.channel(`${channelName}_${reconnectCount}`);
      const stableSubscriptions = JSON.parse(subscriptionsKey) as RealtimeSubscription[];

      for (const subscription of stableSubscriptions) {
        channel = channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: subscription.table,
            ...(subscription.filter ? { filter: subscription.filter } : {}),
          },
          catchUp
        );
      }

      channel.subscribe((status: string) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          setState('live');
          catchUp();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setState('degraded');
        } else if (status === 'CLOSED') {
          setState('unavailable');
        }
      });

      return () => {
        cleanup();
        void supabase.removeChannel(channel);
      };
    } catch {
      queueMicrotask(() => {
        if (!disposed) setState('unavailable');
      });
      return cleanup;
    }
  }, [channelName, router, subscriptionsKey, reconnectCount, reconcileIntervalMs]);

  function handleAction() {
    if (state !== 'live') {
      setState('connecting');
      setReconnectCount(c => c + 1);
    }
    router.refresh();
  }

  const copy = state === 'live'
    ? 'Canlı'
    : state === 'connecting'
    ? 'Bağlanıyor…'
    : state === 'degraded'
    ? 'Bağlantı zayıf'
    : 'Bağlantı kesildi';

  const buttonLabel = state === 'live' ? 'Güncel durumu yenile' : 'Yeniden bağlan';

  return (
    <div
      className={`realtime-indicator is-${state}`}
      role="status"
      aria-live={state === 'unavailable' ? 'assertive' : 'polite'}
    >
      <span aria-hidden="true" />
      <span className="sr-only">{label}: </span>
      {copy}
      <button type="button" onClick={handleAction}>
        {buttonLabel}
      </button>
    </div>
  );
}
