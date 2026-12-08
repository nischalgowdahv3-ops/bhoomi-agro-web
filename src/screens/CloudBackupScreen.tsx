import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  HardDrive,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Share2,
  Smartphone,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../firebase';
import { formatDateShort, type FullShopBackup } from '../types/models';
import { ConfirmDialog, PageHeader } from '../components/ui/CommonUI';

export const CloudBackupScreen: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    cloudSyncStatus,
    cloudSyncError,
    lastSyncedMillis,
    signInWithGoogle,
    signOutGoogle,
    pushLocalRecordsToCloud,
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

  const [emailInput, setEmailInput] = useState(cloudMeta.accountEmail);
  const [deviceInput, setDeviceInput] = useState(cloudMeta.deviceLabel || 'Shop iPhone');
  const [pendingRestore, setPendingRestore] = useState<FullShopBackup | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [pushingCloud, setPushingCloud] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const totalRecords =
    customers.length +
    products.length +
    crops.length +
    pests.length +
    combinations.length +
    stockLogs.length +
    combinationTables.length +
    spraySchedules.length;

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    setPushingCloud(true);
    try {
      await pushLocalRecordsToCloud();
    } finally {
      setPushingCloud(false);
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateCloudMeta({
      ...cloudMeta,
      accountEmail: emailInput.trim(),
      deviceLabel: deviceInput.trim() || 'This Device',
    });
    showToast('Backup identity saved');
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
        subtitle="Real-time Android ↔ iPhone Firestore sync & JSON backups"
        onBack={() => navigate('home')}
      />

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        onChange={handlePickRestoreFile}
        className="hidden"
      />

      {/* Live Android <-> Web Firestore Sync */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-snug">
                Android ↔ iPhone Live Sync
              </h2>
              <p className="text-xs app-text-muted mt-0.5">
                Two-way real-time sync with your Android shop database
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
              Sign in with the <strong>same Google account</strong> used in your Bhoomi Agro Android app. All customers, products, stock logs, crops, pests, chemical mixes, combination tables, and spray schedules will sync automatically in real time.
            </p>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full min-h-[48px] px-4 rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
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

            {cloudSyncError && (
              <div className="rounded-xl badge-danger p-3 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cloudSyncError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handlePushLocalToCloud}
              disabled={pushingCloud}
              className="w-full min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60"
            >
              {pushingCloud ? (
                <Loader2 className="w-4 h-4 animate-spin app-primary-text" />
              ) : (
                <CloudUpload className="w-4 h-4 app-primary-text" />
              )}
              <span>
                {pushingCloud
                  ? 'Uploading local records...'
                  : 'Push Local Records to Cloud'}
              </span>
            </button>
          </div>
        )}

        <div className="rounded-xl app-surface-variant/70 border app-border p-2.5 text-[11px] app-text-muted space-y-1 font-mono-num">
          <div className="flex items-center justify-between gap-2">
            <span>Firebase Project</span>
            <span className="font-semibold truncate">{FIREBASE_PROJECT_ID}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Firestore DB</span>
            <span className="font-semibold truncate">{FIRESTORE_DATABASE_ID}</span>
          </div>
        </div>
      </section>

      {/* Local Storage Summary */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Offline Device Database</h2>
              <p className="text-xs app-text-muted font-mono-num">
                {totalRecords} total records stored locally in IndexedDB
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
              cloudMeta.lastBackupMillis ? 'badge-success' : 'badge-warning'
            }`}
          >
            {cloudMeta.lastBackupMillis ? 'Backed Up' : 'Not Backed Up'}
          </span>
        </div>

        {cloudMeta.lastBackupMillis && (
          <p className="text-xs app-text-muted flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Last backup exported on {formatDateShort(cloudMeta.lastBackupMillis)}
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

      {/* Export / Share / Restore Actions */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Cloud className="w-4 h-4 app-primary-text" />
          Multi-Device Transfer & Cloud Drive Backup
        </h3>
        <p className="text-xs app-text-muted leading-relaxed">
          Save a complete encrypted-safe JSON snapshot directly to iPhone Files (iCloud Drive), Google Drive, or WhatsApp to transfer your shop data across phones and tablets.
        </p>

        <div className="grid sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleShareBackupToCloudDrive}
            className="min-h-[48px] px-4 rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            <span>Save to iCloud / Drive</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-bold text-sm flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4 app-primary-text" />
            <span>Download JSON Backup</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-bold text-sm flex items-center justify-center gap-2"
        >
          <Upload className="w-4 h-4 app-primary-text" />
          <span>Restore from JSON Backup File</span>
        </button>
      </section>

      {/* Operator / Sync Profile */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <h3 className="text-sm font-bold">Operator & Device Label (for Audit Logs)</h3>
        <form onSubmit={handleSaveIdentity} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">
              Operator Email / Account Label
            </label>
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="owner@bhoomiagro.in"
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Device Name</label>
            <input
              type="text"
              value={deviceInput}
              onChange={(e) => setDeviceInput(e.target.value)}
              placeholder="e.g. Counter iPhone"
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>
          <button type="submit" className="w-full min-h-[46px] rounded-xl app-primary-bg font-bold text-sm">
            Save Operator Details
          </button>
        </form>
      </section>

      <ConfirmDialog
        open={!!pendingRestore}
        title="Restore Shop Backup?"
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
