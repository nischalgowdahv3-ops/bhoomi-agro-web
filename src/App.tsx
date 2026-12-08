import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CloudSun,
  Home,
  Leaf,
  Package,
  QrCode,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { BRAND_LOGO_URL, type AppRoute } from './types/models';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ToastContainer } from './components/ui/CommonUI';
import { GlobalSearchHeader } from './components/GlobalSearchHeader';
import { HomeScreen } from './screens/HomeScreen';
import { CustomersScreen } from './screens/CustomersScreen';
import { ProductsScreen } from './screens/ProductsScreen';
import { StockControlScreen } from './screens/StockControlScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { QrScannerScreen } from './screens/QrScannerScreen';
import { SprayToolsScreen } from './screens/SprayToolsScreen';
import { WeatherScreen } from './screens/WeatherScreen';
import { CloudBackupScreen } from './screens/CloudBackupScreen';
import { CombinationTableScreen } from './screens/CombinationTableScreen';
import { CropsScreen } from './screens/CropsScreen';
import { PestsScreen } from './screens/PestsScreen';
import { ChemicalMixesScreen } from './screens/ChemicalMixesScreen';
import { ExcelScreen } from './screens/ExcelScreen';
import { DiseaseScannerScreen } from './screens/DiseaseScannerScreen';

const PRIMARY_TABS: { id: AppRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
  { id: 'customers', label: 'Customers', icon: <Users className="w-5 h-5" /> },
  { id: 'products', label: 'Products', icon: <Package className="w-5 h-5" /> },
  { id: 'stock', label: 'Stock', icon: <Boxes className="w-5 h-5" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
];

const AppShell: React.FC = () => {
  const { ready, route, navigate, shopProfile } = useApp();
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [railLogoErr, setRailLogoErr] = useState(false);
  const activeLogoUrl = shopProfile.shopLogo || BRAND_LOGO_URL;

  useEffect(() => {
    setRailLogoErr(false);
  }, [activeLogoUrl]);

  const handleQuickPhotoSelected = (file: File) => {
    setPendingPhotoFile(file);
    navigate('disease-scanner');
  };

  const activePrimaryTab: AppRoute =
    route === 'customers' ||
    route === 'products' ||
    route === 'stock' ||
    route === 'settings'
      ? route
      : 'home';

  if (!ready) {
    return (
      <div className="min-h-dvh app-bg flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-2xl bg-white border border-black/10 p-2 shadow-sm flex items-center justify-center">
            <img
              src={activeLogoUrl}
              alt="Bhoomi Agro Traders"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
          <p className="text-sm font-bold">Loading Bhoomi Agro Traders...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh app-bg flex flex-col min-[840px]:flex-row">
      <OfflineIndicator />

      {/* Desktop / Tablet (>= 840px) Left Navigation Rail */}
      <aside className="hidden min-[840px]:flex flex-col w-64 shrink-0 app-surface border-r app-border sticky top-0 h-dvh p-4 justify-between">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="w-full flex items-center gap-3 text-left p-2 rounded-2xl hover:opacity-90"
          >
            <div className="w-11 h-11 rounded-xl bg-white border border-black/10 p-1 flex items-center justify-center shrink-0 overflow-hidden">
              {!railLogoErr ? (
                <img
                  src={activeLogoUrl}
                  alt="Bhoomi Agro Traders"
                  referrerPolicy="no-referrer"
                  onError={() => setRailLogoErr(true)}
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : (
                <Leaf className="w-6 h-6 text-emerald-600" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold truncate leading-tight">
                {shopProfile.shopName || 'Bhoomi Agro Traders'}
              </p>
              <p className="text-[11px] app-text-muted truncate">Agro Management</p>
            </div>
          </button>

          <nav className="space-y-1.5" aria-label="Primary Navigation">
            {PRIMARY_TABS.map((t) => {
              const isActive = activePrimaryTab === t.id && route === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(t.id)}
                  className={`w-full min-h-[48px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-bold transition ${
                    isActive
                      ? 'app-primary-bg shadow-xs'
                      : 'hover:bg-[var(--surface-variant)] app-text-muted'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-3 border-t app-border space-y-1.5">
            <button
              type="button"
              onClick={() => navigate('qr')}
              className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-xs font-bold transition ${
                route === 'qr' ? 'app-primary-bg' : 'app-surface-variant'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>QR Stock & Billing</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('weather')}
              className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-xs font-bold transition ${
                route === 'weather' ? 'app-primary-bg' : 'app-surface-variant'
              }`}
            >
              <CloudSun className="w-4 h-4" />
              <span>Spray Weather</span>
            </button>
          </div>
        </div>

        <div className="pt-4 border-t app-border">
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Column with Sticky Global Search Header */}
      <div className="flex-1 min-w-0 flex flex-col">
        <GlobalSearchHeader />
        <main className="flex-1 min-w-0 mb-nav-safe min-[840px]:pb-10 px-4 sm:px-6 lg:px-8 py-4">
          <div className="max-w-5xl mx-auto">
            {route === 'home' && <HomeScreen onQuickPhotoSelected={handleQuickPhotoSelected} />}
            {route === 'customers' && <CustomersScreen />}
            {route === 'products' && <ProductsScreen />}
            {route === 'stock' && <StockControlScreen />}
            {route === 'settings' && <SettingsScreen />}
            {route === 'qr' && <QrScannerScreen />}
            {route === 'spray-tools' && <SprayToolsScreen />}
            {route === 'weather' && <WeatherScreen />}
            {route === 'cloud-backup' && <CloudBackupScreen />}
            {route === 'combination-table' && <CombinationTableScreen />}
            {route === 'crops' && <CropsScreen />}
            {route === 'pests' && <PestsScreen />}
            {route === 'chemical-mixes' && <ChemicalMixesScreen />}
            {route === 'excel' && <ExcelScreen />}
            {route === 'disease-scanner' && (
              <DiseaseScannerScreen
                pendingFile={pendingPhotoFile}
                onClearPendingFile={() => setPendingPhotoFile(null)}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile (< 840px) Fixed 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Bottom Navigation"
        className="min-[840px]:hidden fixed bottom-0 left-0 right-0 z-40 app-surface/95 backdrop-blur-md border-t app-border pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center max-w-lg mx-auto px-1">
          {PRIMARY_TABS.map((t) => {
            const isActive = activePrimaryTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(t.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition ${
                  isActive ? 'app-primary-text font-bold' : 'app-text-muted font-medium'
                }`}
              >
                <span
                  className={`px-3 py-1 rounded-full transition ${
                    isActive ? 'app-surface-variant' : ''
                  }`}
                >
                  {t.icon}
                </span>
                <span className="text-[10px] leading-none whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ToastContainer />
    </div>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error?.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message);
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error;
      }
    } catch {
      // plain string error
    }
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('AppErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh app-bg flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-[20px] app-surface border app-border p-6 space-y-4 text-center shadow-sm">
            <div className="w-12 h-12 rounded-2xl badge-danger mx-auto flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold">Something went wrong</h1>
              <p className="text-xs app-text-muted leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </AppErrorBoundary>
  );
}
