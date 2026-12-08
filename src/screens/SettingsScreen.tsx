import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  FileSpreadsheet,
  ImagePlus,
  LogIn,
  LogOut,
  Palette,
  RotateCcw,
  Save,
  Smartphone,
  Store,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_LOGO_URL, UI_THEMES, type ThemeId } from '../types/models';
import { ConfirmDialog, PageHeader } from '../components/ui/CommonUI';
import { PWAInstallButton } from '../components/PWAInstallButton';

const THEME_ORDER: ThemeId[] = [
  'Cream',
  'Pure White',
  'Vibrant Green',
  'Sky Blue',
  'Warm Peach',
  'Lavender',
  'Dark Slate',
];

export const SettingsScreen: React.FC = () => {
  const {
    shopProfile,
    theme,
    setTheme,
    updateShopProfile,
    resetAllData,
    navigate,
    firebaseUser,
    cloudSyncStatus,
    signInWithGoogle,
    signOutGoogle,
    showToast,
  } = useApp();

  const logoInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    shopName: shopProfile.shopName,
    ownerName: shopProfile.ownerName,
    shopPhone: shopProfile.shopPhone,
    shopAddress: shopProfile.shopAddress,
    licenseInfo: shopProfile.licenseInfo,
    lowStockThreshold: String(shopProfile.lowStockThreshold),
    expiryWarningDays: String(shopProfile.expiryWarningDays),
  });
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setForm({
      shopName: shopProfile.shopName,
      ownerName: shopProfile.ownerName,
      shopPhone: shopProfile.shopPhone,
      shopAddress: shopProfile.shopAddress,
      licenseInfo: shopProfile.licenseInfo,
      lowStockThreshold: String(shopProfile.lowStockThreshold),
      expiryWarningDays: String(shopProfile.expiryWarningDays),
    });
  }, [shopProfile]);

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 256;
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('Canvas unavailable'));
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          };
          img.onerror = () => reject(new Error('Invalid image file'));
          img.src = String(reader.result || '');
        };
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });
      await updateShopProfile({
        ...shopProfile,
        shopLogo: dataUrl,
      });
      showToast('Shop logo updated & synced');
    } catch {
      showToast('Could not process selected logo image', 'error');
    }
  };

  const handleResetLogo = async () => {
    await updateShopProfile({
      ...shopProfile,
      shopLogo: '',
    });
    showToast('Shop logo reset to default');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateShopProfile({
      ...shopProfile,
      shopName: form.shopName.trim() || 'Bhoomi Agro Traders',
      ownerName: form.ownerName.trim() || 'Shop Owner',
      shopPhone: form.shopPhone.trim(),
      shopAddress: form.shopAddress.trim(),
      licenseInfo: form.licenseInfo.trim(),
      lowStockThreshold: Math.max(0, Number(form.lowStockThreshold) || 10),
      expiryWarningDays: Math.max(1, Number(form.expiryWarningDays) || 30),
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Settings" subtitle="Shop profile, 7 UI themes & data tools" />

      {/* 7 UI Themes Picker Grid */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 app-primary-text" />
          <div>
            <h2 className="text-base font-bold">App Theme</h2>
            <p className="text-xs app-text-muted">7 switchable themes saved automatically</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {THEME_ORDER.map((id) => {
            const cfg = UI_THEMES[id];
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                className={`p-3 rounded-2xl border text-left transition relative ${
                  active ? 'ring-2 ring-[var(--primary)] border-[var(--primary)]' : 'app-border'
                }`}
                style={{ backgroundColor: cfg.bg, color: cfg.text }}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 rounded-full border border-black/15"
                      style={{ backgroundColor: cfg.primary }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-black/15"
                      style={{ backgroundColor: cfg.surface }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-black/15"
                      style={{ backgroundColor: cfg.surfaceVariant }}
                    />
                  </div>
                  {active && (
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: cfg.primary, color: cfg.primaryText }}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold">{cfg.label}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Shop Profile Form */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Store className="w-5 h-5 app-primary-text" />
          <h2 className="text-base font-bold">Shop Profile</h2>
        </div>

        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          onChange={handleLogoFileSelected}
          className="hidden"
        />

        <div className="rounded-2xl app-surface-variant p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-white border border-black/10 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={shopProfile.shopLogo || BRAND_LOGO_URL}
                alt="Shop logo preview"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold">Shop Logo</p>
              <p className="text-xs app-text-muted">Synced across devices with Cloud Sync</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="min-h-[40px] px-3 rounded-xl app-primary-bg text-xs font-bold flex items-center gap-1.5"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
            {shopProfile.shopLogo && (
              <button
                type="button"
                onClick={handleResetLogo}
                className="min-h-[40px] min-w-[40px] rounded-xl app-surface border app-border flex items-center justify-center"
                title="Reset to default logo"
                aria-label="Reset shop logo"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Shop Name</label>
              <input
                type="text"
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Owner Name</label>
              <input
                type="text"
                value={form.ownerName}
                onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Shop Phone</label>
              <input
                type="tel"
                value={form.shopPhone}
                onChange={(e) => setForm({ ...form, shopPhone: e.target.value })}
                placeholder="Shop contact number"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">
                Agro License / GST Info
              </label>
              <input
                type="text"
                value={form.licenseInfo}
                onChange={(e) => setForm({ ...form, licenseInfo: e.target.value })}
                placeholder="License / GSTIN"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Shop Address</label>
            <textarea
              rows={2}
              value={form.shopAddress}
              onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
              placeholder="Shop location shown on Home header and print receipts"
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">
                Low Stock Threshold
              </label>
              <input
                type="number"
                min={0}
                value={form.lowStockThreshold}
                onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">
                Expiry Warning (Days)
              </label>
              <input
                type="number"
                min={1}
                value={form.expiryWarningDays}
                onChange={(e) => setForm({ ...form, expiryWarningDays: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>Save Shop Profile</span>
          </button>
        </form>
      </section>

      {/* Android Live Cloud Sync Card */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Smartphone className="w-5 h-5 app-primary-text shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-snug">Android ↔ Web Live Sync</h2>
              <p className="text-xs app-text-muted truncate">
                {firebaseUser
                  ? firebaseUser.email || firebaseUser.displayName
                  : 'Sign in with the same Google account as your Android app'}
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${
              !firebaseUser
                ? 'badge-warning'
                : cloudSyncStatus === 'error'
                ? 'badge-danger'
                : cloudSyncStatus === 'connecting'
                ? 'badge-info'
                : 'badge-success'
            }`}
          >
            {!firebaseUser
              ? 'Not Signed In'
              : cloudSyncStatus === 'error'
              ? 'Error'
              : cloudSyncStatus === 'connecting'
              ? 'Syncing'
              : 'Synced'}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-2.5">
          {!firebaseUser ? (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="min-h-[48px] px-4 rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in with Google</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => signOutGoogle()}
              className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('cloud-backup')}
            className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-2"
          >
            <Cloud className="w-4 h-4 app-primary-text" />
            <span>Manage Cloud Sync</span>
          </button>
        </div>
      </section>

      {/* Data Tools & Install */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-2.5">
        <h2 className="text-sm font-bold mb-1">Backup, Import & App Install</h2>
        <div className="grid sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => navigate('cloud-backup')}
            className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-2"
          >
            <Cloud className="w-4 h-4 app-primary-text" />
            <span>Cloud Backup / Restore</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('excel')}
            className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4 app-primary-text" />
            <span>Excel Import / Export</span>
          </button>
        </div>

        <PWAInstallButton />

        <button
          type="button"
          onClick={() => setConfirmReset(true)}
          className="w-full min-h-[46px] px-4 rounded-2xl badge-danger font-bold text-sm flex items-center justify-center gap-2 mt-2"
        >
          <Trash2 className="w-4 h-4" />
          <span>Clear All Shop Records</span>
        </button>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Clear All Shop Records?"
        message="This will permanently delete all locally stored customers, products, crops, pests, mixes, combination tables, spray schedules, and stock logs. Export a JSON backup first if you need to keep your data."
        confirmLabel="Clear Everything"
        onConfirm={async () => {
          await resetAllData();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
};
