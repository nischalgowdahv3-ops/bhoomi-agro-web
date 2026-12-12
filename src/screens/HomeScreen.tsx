import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Bug,
  Camera,
  ChevronRight,
  Cloud,
  CloudRain,
  CloudSun,
  FileSpreadsheet,
  FlaskConical,
  Leaf,
  LogIn,
  Package,
  QrCode,
  Settings,
  ShieldAlert,
  Sparkles,
  SprayCan,
  Table2,
  Upload,
  Users,
  Wind,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_LOGO_URL, getExpiryStatus } from '../types/models';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { LiveCounterStrip } from '../components/LiveCounterStrip';

interface HomeScreenProps {
  onQuickPhotoSelected: (file: File) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onQuickPhotoSelected }) => {
  const {
    shopProfile,
    weatherLocation,
    weather,
    weatherLoading,
    customers,
    products,
    crops,
    pests,
    combinations,
    combinationTables,
    lowStockProducts,
    expiringProducts,
    dueSchedulesCount,
    cloudMeta,
    firebaseUser,
    cloudSyncStatus,
    signInWithGoogle,
    navigate,
  } = useApp();

  const [logoFailed, setLogoFailed] = useState(false);
  const activeLogoUrl = shopProfile.shopLogo || BRAND_LOGO_URL;

  useEffect(() => {
    setLogoFailed(false);
  }, [activeLogoUrl]);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onQuickPhotoSelected(file);
    }
    e.target.value = '';
  };

  const stockAlertsCount = lowStockProducts.length + expiringProducts.length;
  const verdictBadgeClass =
    weather?.verdict === 'GOOD'
      ? 'badge-success'
      : weather?.verdict === 'CAUTION'
      ? 'badge-warning'
      : weather?.verdict === 'AVOID'
      ? 'badge-danger'
      : 'badge-info';

  const modules = [
    {
      id: 'qr' as const,
      title: 'QR Stock & Bill',
      subtitle: 'Scan stock & checkout',
      badge: 'Scan',
      badgeClass: 'badge-success',
      icon: <QrCode className="w-5 h-5" />,
    },
    {
      id: 'spray-tools' as const,
      title: 'Spray & Dosage',
      subtitle: 'Calc, PHI & mix check',
      badge: dueSchedulesCount > 0 ? `${dueSchedulesCount} due` : '3 tools',
      badgeClass: dueSchedulesCount > 0 ? 'badge-warning' : 'badge-info',
      icon: <SprayCan className="w-5 h-5" />,
    },
    {
      id: 'weather' as const,
      title: 'Spray Weather',
      subtitle: 'Rain & wind windows',
      badge: weather ? weather.verdictLabel.split(' ')[0] : 'Live',
      badgeClass: verdictBadgeClass,
      icon: <CloudSun className="w-5 h-5" />,
    },
    {
      id: 'cloud-backup' as const,
      title: 'Cloud Backup',
      subtitle: firebaseUser ? 'Android live sync' : 'Multi-device sync',
      badge: firebaseUser
        ? cloudSyncStatus === 'synced'
          ? 'Synced'
          : cloudSyncStatus === 'connecting'
          ? 'Syncing'
          : cloudSyncStatus === 'error'
          ? 'Error'
          : 'Synced'
        : cloudMeta.lastBackupMillis
        ? 'Backed Up'
        : 'Sign In',
      badgeClass: firebaseUser
        ? cloudSyncStatus === 'synced'
          ? 'badge-success'
          : cloudSyncStatus === 'connecting'
          ? 'badge-info'
          : cloudSyncStatus === 'error'
          ? 'badge-danger'
          : 'badge-success'
        : cloudMeta.lastBackupMillis
        ? 'badge-success'
        : 'badge-warning',
      icon: <Cloud className="w-5 h-5" />,
    },
    {
      id: 'combination-table' as const,
      title: 'Combination Table',
      subtitle: 'Crop & disease grid',
      badge: String(combinationTables.length),
      badgeClass: 'badge-info',
      icon: <Table2 className="w-5 h-5" />,
    },
    {
      id: 'customers' as const,
      title: 'Customers',
      subtitle: 'Directory & villages',
      badge: String(customers.length),
      badgeClass: 'badge-info',
      icon: <Users className="w-5 h-5" />,
    },
    {
      id: 'products' as const,
      title: 'Products',
      subtitle: '8 agro categories',
      badge: String(products.length),
      badgeClass: 'badge-success',
      icon: <Package className="w-5 h-5" />,
    },
    {
      id: 'stock' as const,
      title: 'Stock Control',
      subtitle: 'Adjustments & logs',
      badge: `${stockAlertsCount} alerts`,
      badgeClass: stockAlertsCount > 0 ? 'badge-warning' : 'badge-success',
      icon: <Boxes className="w-5 h-5" />,
    },
    {
      id: 'crops' as const,
      title: 'Crops',
      subtitle: 'Seasons & guidance',
      badge: String(crops.length),
      badgeClass: 'badge-success',
      icon: <Leaf className="w-5 h-5" />,
    },
    {
      id: 'pests' as const,
      title: 'Pests & Diseases',
      subtitle: 'Symptoms & control',
      badge: String(pests.length),
      badgeClass: 'badge-warning',
      icon: <Bug className="w-5 h-5" />,
    },
    {
      id: 'chemical-mixes' as const,
      title: 'Chemical Mixes',
      subtitle: 'Dosage per L / acre',
      badge: String(combinations.length),
      badgeClass: 'badge-info',
      icon: <FlaskConical className="w-5 h-5" />,
    },
    {
      id: 'excel' as const,
      title: 'Excel Import/Export',
      subtitle: 'XLSX & CSV tools',
      badge: 'XLSX',
      badgeClass: 'badge-success',
      icon: <FileSpreadsheet className="w-5 h-5" />,
    },
    {
      id: 'settings' as const,
      title: 'Settings',
      subtitle: 'Shop, theme & cloud',
      badge: '',
      badgeClass: '',
      icon: <Settings className="w-5 h-5" />,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Hidden native inputs for instant iPhone camera & photo library */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 1) Brand Header Card */}
      <section className="rounded-[20px] app-surface border app-border p-4 flex items-center justify-between gap-3.5 shadow-xs">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-white border border-black/10 p-1.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
            {!logoFailed ? (
              <img
                src={activeLogoUrl}
                alt="Bhoomi Agro Traders logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-contain rounded-xl"
              />
            ) : (
              <Leaf className="w-8 h-8 text-emerald-600" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">
              {shopProfile.shopName || 'Bhoomi Agro Traders'}
            </h1>
            <p className="text-xs sm:text-sm app-text-muted truncate mt-0.5">
              {shopProfile.shopAddress || 'Agricultural Business & Inventory'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => navigate('cloud-backup')}
              className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition active:scale-95 ${
                cloudSyncStatus === 'error'
                  ? 'badge-danger'
                  : cloudSyncStatus === 'connecting'
                  ? 'badge-info'
                  : 'badge-success'
              }`}
              title={firebaseUser.email || 'Cloud Sync'}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>
                {cloudSyncStatus === 'connecting'
                  ? 'Syncing'
                  : cloudSyncStatus === 'error'
                  ? 'Sync Err'
                  : 'Synced'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="min-h-[38px] px-3 rounded-xl app-primary-bg text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              title="Sign in with Google to sync with Android"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>
        </div>
      </section>

      {/* Live Multi-Counter Sync Strip */}
      <LiveCounterStrip />

      {/* 2) Live Weather-Aware Spray Advisory Banner */}
      <button
        type="button"
        onClick={() => navigate('weather')}
        className="w-full text-left rounded-[20px] app-surface border app-border p-4 transition active:scale-[0.99] shadow-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text shrink-0">
              {weather?.verdict === 'AVOID' ? (
                <CloudRain className="w-5 h-5 text-red-600" />
              ) : (
                <CloudSun className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold app-text-muted truncate">
                  {weatherLocation.name} · Spray Weather
                </span>
                {weather && (
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${verdictBadgeClass}`}>
                    {weather.verdictLabel}
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold mt-1 line-clamp-1">
                {weatherLoading && !weather
                  ? 'Checking live wind & rainfall...'
                  : weather
                  ? weather.headline
                  : 'Tap to load live spray advisory'}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0 flex flex-col items-end">
            {weather ? (
              <>
                <span className="text-lg font-extrabold font-mono-num leading-tight">
                  {weather.currentTempC}°C
                </span>
                <span className="text-[11px] app-text-muted font-mono-num flex items-center gap-1 mt-0.5">
                  <Wind className="w-3 h-3" /> {weather.currentWindKmh} km/h
                </span>
              </>
            ) : (
              <ChevronRight className="w-5 h-5 app-text-muted mt-2" />
            )}
          </div>
        </div>
      </button>

      {/* 4) Crop Disease & Pest Photo Scanner Card */}
      <section className="rounded-[20px] app-surface border app-border p-4 shadow-xs">
        <div className="flex items-start justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-snug">Crop Disease & Pest Photo Scanner</h2>
              <p className="text-xs app-text-muted mt-0.5">
                Snap a leaf or pest photo for instant diagnosis, dosage & matching shop stock
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="min-h-[48px] px-4 rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
          >
            <Camera className="w-4 h-4" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
          >
            <Upload className="w-4 h-4 app-primary-text" />
            <span>Upload Photo</span>
          </button>
        </div>
      </section>

      {/* 5) 2x2 KPI Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => navigate('customers')}
          className="rounded-[18px] app-surface border app-border p-4 text-left transition active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold app-text-muted">Customers</span>
            <Users className="w-4 h-4 app-primary-text" />
          </div>
          <p className="text-2xl font-extrabold font-mono-num mt-2">{customers.length}</p>
        </button>

        <button
          type="button"
          onClick={() => navigate('products')}
          className="rounded-[18px] app-surface border app-border p-4 text-left transition active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold app-text-muted">Products</span>
            <Package className="w-4 h-4 app-primary-text" />
          </div>
          <p className="text-2xl font-extrabold font-mono-num mt-2">{products.length}</p>
        </button>

        <button
          type="button"
          onClick={() => navigate('stock')}
          className="rounded-[18px] app-surface border app-border p-4 text-left transition active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold app-text-muted">Low Stock</span>
            <AlertTriangle
              className={`w-4 h-4 ${lowStockProducts.length > 0 ? 'text-amber-600' : 'app-text-muted'}`}
            />
          </div>
          <p className="text-2xl font-extrabold font-mono-num mt-2">{lowStockProducts.length}</p>
        </button>

        <button
          type="button"
          onClick={() => navigate('products')}
          className="rounded-[18px] app-surface border app-border p-4 text-left transition active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold app-text-muted">Expiry Alerts</span>
            <ShieldAlert
              className={`w-4 h-4 ${expiringProducts.length > 0 ? 'text-red-600' : 'app-text-muted'}`}
            />
          </div>
          <p className="text-2xl font-extrabold font-mono-num mt-2">{expiringProducts.length}</p>
        </button>
      </section>

      {/* 6) Conditional Inventory Attention Needed Warning Card */}
      {(lowStockProducts.length > 0 || expiringProducts.length > 0) && (
        <section className="rounded-[20px] app-surface border border-amber-400/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <h2 className="text-sm font-bold">Inventory Attention Needed</h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('stock')}
              className="text-xs font-semibold app-primary-text whitespace-nowrap"
            >
              Manage Stock
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {lowStockProducts.length > 0 && (
              <div className="rounded-2xl app-surface-variant p-3 space-y-1.5">
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                  Low Stock (≤ {shopProfile.lowStockThreshold})
                </p>
                {lowStockProducts.slice(0, 3).map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate font-medium">{p.tradeName}</span>
                    <span className="badge-warning px-1.5 py-0.5 rounded font-mono-num font-bold shrink-0">
                      {p.stockQuantity} left
                    </span>
                  </div>
                ))}
              </div>
            )}

            {expiringProducts.length > 0 && (
              <div className="rounded-2xl app-surface-variant p-3 space-y-1.5">
                <p className="text-xs font-bold text-red-700 dark:text-red-400">
                  Expiry Alerts ({shopProfile.expiryWarningDays}d window)
                </p>
                {expiringProducts.slice(0, 3).map((p) => {
                  const status = getExpiryStatus(p.expiryDate, shopProfile.expiryWarningDays);
                  return (
                    <div key={p.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="truncate font-medium">{p.tradeName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono-num font-bold shrink-0 ${
                          status === 'expired' ? 'badge-danger' : 'badge-warning'
                        }`}
                      >
                        {status === 'expired' ? 'Expired' : p.expiryDate}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 7) Business Modules — 2-Column Grid of Exact 13 Module Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight">Business Modules</h2>
          <span className="text-xs app-text-muted">13 modules</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {modules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => navigate(mod.id)}
              className="rounded-[18px] app-surface border app-border p-3.5 text-left flex flex-col justify-between min-h-[112px] transition active:scale-[0.98] hover:border-[var(--primary)]/60"
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="w-10 h-10 rounded-xl app-surface-variant flex items-center justify-center app-primary-text shrink-0">
                  {mod.icon}
                </div>
                {mod.badge && (
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold font-mono-num shrink-0 ${mod.badgeClass}`}>
                    {mod.badge}
                  </span>
                )}
              </div>
              <div className="mt-3 min-w-0">
                <p className="text-sm font-bold leading-tight truncate">{mod.title}</p>
                <p className="text-xs app-text-muted truncate mt-0.5">{mod.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Mobile Install Prompt Banner */}
      <div className="sm:hidden pt-1">
        <PWAInstallButton />
      </div>
    </div>
  );
};
