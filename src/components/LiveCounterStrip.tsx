import React from 'react';
import { AlertCircle, Cloud, CloudOff, MonitorSmartphone, Radio } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface LiveCounterStripProps {
  compact?: boolean;
}

export const LiveCounterStrip: React.FC<LiveCounterStripProps> = ({ compact = false }) => {
  const {
    firebaseUser,
    cloudSyncStatus,
    cloudSyncError,
    counterName,
    activeCounters,
    latestStockSummary,
    navigate,
    signInWithGoogle,
  } = useApp();

  const activeCount = Math.max(activeCounters.length, firebaseUser && cloudSyncStatus === 'synced' ? 1 : 0);

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl app-surface border app-border px-3.5 py-2.5 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <CloudOff className="w-4 h-4 text-amber-600 shrink-0" />
          <p className="text-xs font-semibold truncate">
            Offline Mode · Sign in with Google for live multi-counter sync
          </p>
        </div>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="min-h-[32px] px-3 rounded-xl app-primary-bg text-[11px] font-bold shrink-0 active:scale-95 transition"
        >
          Sign In
        </button>
      </div>
    );
  }

  const isError = cloudSyncStatus === 'error';
  const isConnecting = cloudSyncStatus === 'connecting';

  return (
    <button
      type="button"
      onClick={() => navigate('cloud-backup')}
      className={`w-full text-left rounded-2xl border px-3.5 py-2.5 transition active:scale-[0.99] ${
        isError
          ? 'bg-red-50/80 dark:bg-red-950/30 border-red-400/70'
          : 'app-surface app-border'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {isError ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : isConnecting ? (
            <Cloud className="w-4 h-4 text-sky-600 animate-pulse shrink-0" />
          ) : (
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
          )}
          <span className="text-xs font-bold truncate">
            {isError
              ? `Sync Issue • ${counterName}`
              : isConnecting
              ? `Connecting • ${counterName}...`
              : `Live • ${counterName} • ${activeCount} ${activeCount === 1 ? 'counter' : 'counters'} active`}
          </span>
        </div>

        {!compact && activeCounters.length > 0 && !isError && (
          <div className="flex items-center gap-1 flex-wrap">
            {activeCounters.slice(0, 3).map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg app-surface-variant border app-border text-[10px] font-semibold"
              >
                <MonitorSmartphone className="w-3 h-3 text-emerald-600" />
                <span className="max-w-[96px] truncate">{c.counterName}</span>
              </span>
            ))}
            {activeCounters.length > 3 && (
              <span className="text-[10px] font-bold app-text-muted">
                +{activeCounters.length - 3}
              </span>
            )}
          </div>
        )}
      </div>

      {isError && cloudSyncError ? (
        <p className="text-[11px] text-red-700 dark:text-red-300 mt-1 line-clamp-1">
          {cloudSyncError} — Tap to view troubleshooting
        </p>
      ) : latestStockSummary ? (
        <p className="text-[11px] app-text-muted mt-1 flex items-center gap-1.5 truncate font-mono-num">
          <Radio className="w-3 h-3 text-emerald-600 shrink-0" />
          <span className="truncate">{latestStockSummary}</span>
        </p>
      ) : null}
    </button>
  );
};
