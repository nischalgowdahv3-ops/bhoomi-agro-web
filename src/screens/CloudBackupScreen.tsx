import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  HardDrive,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Share2,
  ShieldAlert,
  Smartphone,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../firebase';
import { formatDateShort, type FullShopBackup } from '../types/models';
import { ConfirmDialog, PageHeader } from '../components/ui/CommonUI';

function formatRelativeActive(millis: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - millis) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return formatDateShort(millis);
}

export const CloudBackupScreen: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    cloudSyncStatus,
    cloudSyncError,
    lastSyncedMillis,
    counters,
    activeCounters,
    counterDeviceId,
    counterName,
    counterPlatform,
    latestStockSummary,
    autoBackupEnabled,
    signInWithGoogle,
    signOutGoogle,
    updateCounterName,
    setAutoBackupEnabled,
    backupAllToCloud,
    restoreAllFromCloud,
    twoWaySyncCloud,
    customers,
    products,
    crops,
    pests,
    combinations,
    stockLogs,
    combinationTables,
    spraySchedules,
    cloudMeta,
    updateCloudMeta,
    exportFullBackupObject,
    importFullBackupObject,
    navigate,
    showToast,
  } = useApp();

  const [counterNameInput, setCounterNameInput] = useState(counterName);
  const [pendingRestore, setPendingRestore] = useState<FullShopBackup | null>(null);
  const [confirmCloudRestore, setConfirmCloudRestore] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [busyAction, setBusyAction] = useState<'backup' | 'restore' | 'merge' | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCounterNameInput(counterName);
  }, [counterName]);

  const totalRecords =
    customers.length +
    products.length +
    crops.length +
    pests.length +
    combinations.length +
    stockLogs.length +
    combinationTables.length +
    spraySchedules.length;

  const isPermissionDenied =
    !!cloudSyncError &&
    /permission-denied|PERMISSION_DENIED|insufficient permissions/i.test(cloudSyncError);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const runCloudAction = async (kind: 'backup' | 'restore' | 'merge') => {
    setBusyAction(kind);
    try {
      if (kind === 'backup') await backupAllToCloud();
      else if (kind === 'restore') await restoreAllFromCloud();
      else await twoWaySyncCloud();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveCounterName = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateCounterName(counterNameInput);
  };

  const handleCopyLinkDetails = async () => {
    const text = [
      `Bhoomi Agro Traders — Multi-Counter Sync Coordinates`,
      `Firebase Project ID: ${FIREBASE_PROJECT_ID}`,
      `Firestore Database ID: ${FIRESTORE_DATABASE_ID}`,
      `Google Account Email: ${firebaseUser?.email || 'Not signed in'}`,
      `Account UID: ${firebaseUser?.uid || 'Not signed in'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(true);
      showToast('Link coordinates & Account UID copied');
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      showToast('Copy failed — select and copy text manually', 'info');
    }
  };

  const handleDownloadBackup = async () => {
    const backup = exportFullBackupObject();
    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `bhoomi_agro_backup_${stamp}.json`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    await updateCloudMeta({ ...cloudMeta, lastBackupMillis: Date.now() });
    showToast(`Downloaded ${filename}`);
  };

  const handleShareBackupToCloudDrive = async () => {
    const backup = exportFullBackupObject();
    const json = JSON.stringify(backup, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `bhoomi_agro_backup_${stamp}.json`;
    const file = new File([json], filename, { type: 'application/json' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: 'Bhoomi Agro Traders Backup',
          text: 'Full shop inventory & customer backup file',
          files: [file],
        });
        await updateCloudMeta({ ...cloudMeta, lastBackupMillis: Date.now() });
        showToast('Backup shared to Cloud / Drive');
        return;
      } catch {
        // user canceled or unsupported
      }
    }
    await handleDownloadBackup();
  };

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullShopBackup;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.products)) {
        showToast('Invalid Bhoomi Agro backup JSON file', 'error');
        return;
      }
      setPendingRestore(parsed);
    } catch {
      showToast('Could not read JSON backup file', 'error');
    }
  };

  const syncStatusBadge =
    cloudSyncStatus === 'synced'
      ? { label: 'Live Synced', cls: 'badge-success' }
      : cloudSyncStatus === 'connecting'
      ? { label: 'Connecting...', cls: 'badge-info' }
      : cloudSyncStatus === 'error'
      ? { label: 'Sync Error', cls: 'badge-danger' }
      : { label: 'Not Signed In', cls: 'badge-warning' };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cloud Sync & Backup"
        subtitle="Real-time multi-counter stock sync & full 9-collection backup"
        onBack={() => navigate('home')}
      />

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        onChange={handlePickRestoreFile}
        className="hidden"
      />

      {/* 1) Live Android <-> iOS/Web Firestore Multi-Counter Sync */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-snug">
                Live Multi-Counter Cloud Sync
              </h2>
              <p className="text-xs app-text-muted mt-0.5">
                Atomic stock transactions & real-time sync with Android
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${syncStatusBadge.cls}`}>
            {syncStatusBadge.label}
          </span>
        </div>

        {!authReady ? (
          <div className="rounded-xl app-surface-variant p-3 flex items-center gap-2 text-xs app-text-muted">
            <Loader2 className="w-4 h-4 animate-spin app-primary-text" />
            <span>Checking Google sign-in session...</span>
          </div>
        ) : !firebaseUser ? (
          <div className="space-y-3">
            <p className="text-xs app-text-muted leading-relaxed">
              Sign in with the <strong>exact same Google account</strong> used in your Bhoomi Agro Android app. Both devices will share the same Account UID and sync live stock, logs, counters, customers, crops, pests, chemical mixes, combination tables, and spray schedules.
            </p>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full min-h-[48px] px-4 rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60"
            >
              {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl app-surface-variant p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {firebaseUser.displayName || 'Google Account'}
                </p>
                <p className="text-xs app-text-muted truncate">{firebaseUser.email}</p>
                {lastSyncedMillis && (
                  <p className="text-[11px] app-text-muted flex items-center gap-1 mt-1">
                    <RefreshCw className="w-3 h-3 text-emerald-600" />
                    <span>Last synced {new Date(lastSyncedMillis).toLocaleTimeString()}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => signOutGoogle()}
                className="min-h-[40px] px-3 rounded-xl app-surface border app-border text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>

            {latestStockSummary && (
              <div className="rounded-xl app-surface-variant border app-border px-3 py-2 text-xs font-mono-num">
                <span className="app-text-muted">Latest Stock Update: </span>
                <strong className="app-primary-text">{latestStockSummary}</strong>
              </div>
            )}

            {cloudSyncError && (
              <div className="rounded-xl badge-danger p-3.5 text-xs space-y-2">
                <div className="flex items-start gap-2 font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{cloudSyncError}</span>
                </div>
                {isPermissionDenied && (
                  <div className="pt-1.5 border-t border-red-400/30 space-y-1 text-[11px] leading-relaxed">
                    <p className="font-bold flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Troubleshooting PERMISSION_DENIED:
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      <li>Confirm you are signed in with the exact same Google account used on Android so both share the same Account UID.</li>
                      <li>Verify Project ID is <code className="font-mono-num">{FIREBASE_PROJECT_ID}</code> and Database ID is <code className="font-mono-num">{FIRESTORE_DATABASE_ID}</code>.</li>
                      <li>Try tapping <strong>Sign Out</strong> and signing back in with Google to refresh your Firebase auth token.</li>
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Full 9-Collection Two-Way Sync / Backup / Restore Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => runCloudAction('merge')}
                disabled={!!busyAction}
                className="min-h-[48px] px-3.5 rounded-2xl app-primary-bg font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition disabled:opacity-60"
              >
                {busyAction === 'merge' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowLeftRight className="w-4 h-4" />
                )}
                <span>Two-Way Sync Merge</span>
              </button>

              <button
                type="button"
                onClick={() => runCloudAction('backup')}
                disabled={!!busyAction}
                className="min-h-[48px] px-3.5 rounded-2xl app-surface-variant border app-border font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition disabled:opacity-60"
              >
                {busyAction === 'backup' ? (
                  <Loader2 className="w-4 h-4 animate-spin app-primary-text" />
                ) : (
                  <CloudUpload className="w-4 h-4 app-primary-text" />
                )}
                <span>Backup Now</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmCloudRestore(true)}
                disabled={!!busyAction}
                className="min-h-[48px] px-3.5 rounded-2xl app-surface-variant border app-border font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition disabled:opacity-60"
              >
                {busyAction === 'restore' ? (
                  <Loader2 className="w-4 h-4 animate-spin app-primary-text" />
                ) : (
                  <CloudDownload className="w-4 h-4 app-primary-text" />
                )}
                <span>Restore Cloud</span>
              </button>
            </div>

            {/* Auto-Backup Toggle */}
            <div className="rounded-2xl app-surface-variant border app-border p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold">Auto-Backup Changes to Cloud</p>
                <p className="text-[11px] app-text-muted">
                  Automatically sync customers, crops, pests, mixes & tables on save
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoBackupEnabled}
                onClick={() => setAutoBackupEnabled(!autoBackupEnabled)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  autoBackupEnabled ? 'bg-emerald-600' : 'bg-slate-400/50'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    autoBackupEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2) Link Android / Other Counter Card */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl app-surface-variant flex items-center justify-center app-primary-text">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Link Android / Other Counter</h3>
              <p className="text-[11px] app-text-muted">
                Verify both devices match these exact coordinates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyLinkDetails}
            className="min-h-[36px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-95 transition"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="rounded-2xl app-surface-variant/80 border app-border p-3 text-[11px] space-y-1.5 font-mono-num">
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted shrink-0">Project ID</span>
            <span className="font-bold truncate">{FIREBASE_PROJECT_ID}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted shrink-0">Database ID</span>
            <span className="font-bold truncate">{FIRESTORE_DATABASE_ID}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted shrink-0">Google Email</span>
            <span className="font-bold truncate">{firebaseUser?.email || 'Sign in required'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted shrink-0">Account UID</span>
            <span className="font-bold truncate">{firebaseUser?.uid || '—'}</span>
          </div>
        </div>
      </section>

      {/* 3) Active Store Counters & Counter Name */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl app-surface-variant flex items-center justify-center app-primary-text">
              <MonitorSmartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Store Counters ({activeCounters.length} Online)</h3>
              <p className="text-[11px] app-text-muted">
                This device: {counterPlatform} · ID {counterDeviceId.slice(0, 14)}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveCounterName} className="flex gap-2">
          <input
            type="text"
            maxLength={80}
            value={counterNameInput}
            onChange={(e) => setCounterNameInput(e.target.value)}
            placeholder="e.g. iPhone Counter, Billing Desk 2"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-medium"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl app-primary-bg text-xs font-bold shrink-0"
          >
            Save Name
          </button>
        </form>

        {counters.length > 0 && (
          <div className="divide-y divide-[var(--outline)]/50 rounded-2xl app-surface-variant/60 border app-border overflow-hidden">
            {counters.map((c) => {
              const isOnline =
                c.status === 'ONLINE' && Date.now() - c.lastActiveMillis < 5 * 60_000;
              const isSelf = c.id === counterDeviceId;
              return (
                <div key={c.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate flex items-center gap-1.5">
                      <span
                        className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                          isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      <span>{c.counterName}</span>
                      {isSelf && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[10px]">
                          This Device
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] app-text-muted truncate">
                      {c.deviceModel} · {c.platform} · {formatRelativeActive(c.lastActiveMillis)}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      isOnline ? 'badge-success' : 'app-surface border app-border app-text-muted'
                    }`}
                  >
                    {isOnline ? 'ONLINE' : 'OFFLINE'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4) Offline Device Database Summary */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Offline Device Database</h2>
              <p className="text-xs app-text-muted font-mono-num">
                {totalRecords} records across 9 synced collections
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
              cloudMeta.lastBackupMillis ? 'badge-success' : 'badge-warning'
            }`}
          >
            {cloudMeta.lastBackupMillis ? 'Backed Up' : 'Local Only'}
          </span>
        </div>

        {cloudMeta.lastBackupMillis && (
          <p className="text-xs app-text-muted flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Last backup completed on {formatDateShort(cloudMeta.lastBackupMillis)}
          </p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num">
          <div className="rounded-xl app-surface-variant p-2.5">
            <span className="app-text-muted block">Products</span>
            <strong className="text-sm">{products.length}</strong>
          </div>
          <div className="rounded-xl app-surface-variant p-2.5">
            <span className="app-text-muted block">Customers</span>
            <strong className="text-sm">{customers.length}</strong>
          </div>
          <div className="rounded-xl app-surface-variant p-2.5">
            <span className="app-text-muted block">Tables / Mixes</span>
            <strong className="text-sm">{combinationTables.length + combinations.length}</strong>
          </div>
          <div className="rounded-xl app-surface-variant p-2.5">
            <span className="app-text-muted block">Stock Logs</span>
            <strong className="text-sm">{stockLogs.length}</strong>
          </div>
        </div>
      </section>

      {/* 5) Local JSON Snapshot Export / Restore */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Cloud className="w-4 h-4 app-primary-text" />
          Offline JSON Snapshot Backup
        </h3>
        <div className="grid sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleShareBackupToCloudDrive}
            className="min-h-[46px] px-4 rounded-2xl app-primary-bg font-bold text-xs flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            <span>Save to iCloud / Drive</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[46px] px-4 rounded-2xl app-surface-variant border app-border font-bold text-xs flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4 app-primary-text" />
            <span>Download JSON Backup</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full min-h-[46px] px-4 rounded-2xl app-surface-variant border app-border font-bold text-xs flex items-center justify-center gap-2"
        >
          <Upload className="w-4 h-4 app-primary-text" />
          <span>Restore from JSON Backup File</span>
        </button>
      </section>

      <ConfirmDialog
        open={confirmCloudRestore}
        title="Restore All Data from Cloud?"
        message="This will download all 9 collections from your Firebase Cloud database and replace the local records on this device."
        confirmLabel="Restore from Cloud"
        danger={false}
        onConfirm={async () => {
          setConfirmCloudRestore(false);
          await runCloudAction('restore');
        }}
        onCancel={() => setConfirmCloudRestore(false)}
      />

      <ConfirmDialog
        open={!!pendingRestore}
        title="Restore JSON Backup?"
        message={
          pendingRestore
            ? `This will replace current device records with ${pendingRestore.products?.length || 0} products, ${pendingRestore.customers?.length || 0} customers, ${pendingRestore.crops?.length || 0} crops, and ${pendingRestore.combinationTables?.length || 0} combination tables.`
            : ''
        }
        confirmLabel="Restore Backup"
        danger={false}
        onConfirm={async () => {
          if (pendingRestore) {
            await importFullBackupObject(pendingRestore);
            await updateCloudMeta({ ...cloudMeta, lastBackupMillis: Date.now() });
          }
          setPendingRestore(null);
        }}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
};
