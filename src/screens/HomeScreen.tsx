import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Globe,
  Leaf,
  Loader2,
  LogIn,
  Package,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  SprayCan,
  Table2,
  Upload,
  Users,
  Wind,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { searchAgronomyOnline } from '../services/agronomyApi';
import {
  BRAND_LOGO_URL,
  createId,
  formatCurrency,
  getExpiryStatus,
  type OnlineAgronomyResult,
  type Product,
} from '../types/models';
import { ModalSheet } from '../components/ui/CommonUI';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  SUGGESTED_AGRO_PRODUCTS,
  SUGGESTED_COMPOSITIONS,
  SUGGESTED_CROPS,
  SUGGESTED_PESTS_DISEASES,
} from '../data/agroSuggestions';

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
    saveProduct,
    showToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResult, setOnlineResult] = useState<OnlineAgronomyResult | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const activeLogoUrl = shopProfile.shopLogo || BRAND_LOGO_URL;

  useEffect(() => {
    setLogoFailed(false);
  }, [activeLogoUrl]);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const trimmedQuery = query.trim().toLowerCase();

  const localMatches = useMemo(() => {
    if (!trimmedQuery) return null;
    const prod = products
      .filter(
        (p) =>
          p.tradeName.toLowerCase().includes(trimmedQuery) ||
          p.company.toLowerCase().includes(trimmedQuery) ||
          p.chemicalComposition.toLowerCase().includes(trimmedQuery) ||
          p.category.toLowerCase().includes(trimmedQuery) ||
          p.barcode.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 5);
    const cust = customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(trimmedQuery) ||
          c.phoneNumber.toLowerCase().includes(trimmedQuery) ||
          c.village.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 4);
    const comb = combinations
      .filter(
        (m) =>
          m.productNames.toLowerCase().includes(trimmedQuery) ||
          m.chemicalComposition.toLowerCase().includes(trimmedQuery) ||
          m.targetPestOrDisease.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 4);
    const crp = crops
      .filter(
        (c) =>
          c.name.toLowerCase().includes(trimmedQuery) ||
          c.scientificName.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 3);
    const pst = pests
      .filter(
        (p) =>
          p.name.toLowerCase().includes(trimmedQuery) ||
          p.affectedCrops.toLowerCase().includes(trimmedQuery) ||
          p.symptoms.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 3);

    return {
      products: prod,
      customers: cust,
      combinations: comb,
      crops: crp,
      pests: pst,
      total: prod.length + cust.length + comb.length + crp.length + pst.length,
    };
  }, [trimmedQuery, products, customers, combinations, crops, pests]);

  const topicSuggestions = useMemo(() => {
    if (!trimmedQuery) return [];
    const results: { label: string; kind: string; queryText: string }[] = [];
    const seen = new Set<string>();
    const add = (label: string, kind: string, queryText = label) => {
      const k = label.toLowerCase();
      if (seen.has(k) || k === trimmedQuery) return;
      seen.add(k);
      results.push({ label, kind, queryText });
    };

    for (const p of SUGGESTED_AGRO_PRODUCTS) {
      if (
        p.tradeName.toLowerCase().includes(trimmedQuery) ||
        p.chemicalComposition.toLowerCase().includes(trimmedQuery) ||
        p.company.toLowerCase().includes(trimmedQuery) ||
        p.category.toLowerCase().includes(trimmedQuery)
      ) {
        add(`${p.tradeName} (${p.company})`, p.category, p.tradeName);
      }
      if (results.length >= 6) break;
    }
    for (const comp of SUGGESTED_COMPOSITIONS) {
      if (comp.toLowerCase().includes(trimmedQuery)) {
        add(comp, 'Chemical');
      }
      if (results.length >= 10) break;
    }
    for (const pest of SUGGESTED_PESTS_DISEASES) {
      if (pest.toLowerCase().includes(trimmedQuery)) {
        add(pest, 'Pest/Disease');
      }
      if (results.length >= 13) break;
    }
    for (const crop of SUGGESTED_CROPS) {
      if (crop.toLowerCase().includes(trimmedQuery)) {
        add(crop, 'Crop');
      }
      if (results.length >= 16) break;
    }
    return results.slice(0, 8);
  }, [trimmedQuery]);

  const handleOnlineSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setOnlineLoading(true);
    setOnlineError(null);
    setOnlineResult(null);
    try {
      const res = await searchAgronomyOnline(q);
      setOnlineResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Online search failed.';
      setOnlineError(msg);
      showToast(msg, 'error');
    } finally {
      setOnlineLoading(false);
    }
  };

  const handleAddOnlineProduct = async () => {
    if (!onlineResult) return;
    const now = Date.now();
    const newProduct: Product = {
      id: createId('prod'),
      tradeName: onlineResult.title,
      company: onlineResult.company,
      category: onlineResult.category,
      chemicalComposition: onlineResult.chemicalComposition,
      dosage: onlineResult.dosagePerLitre || onlineResult.dosagePerAcre,
      purchasePrice: 0,
      sellingPrice: 0,
      stockQuantity: 0,
      expiryDate: '',
      barcode: '',
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await saveProduct(newProduct);
    setOnlineResult(null);
    setQuery('');
  };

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

      {/* 2) Quick Search Row */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) {
                  handleOnlineSearch();
                }
              }}
              placeholder="Quick search shop or look up online..."
              className="w-full min-h-[48px] pl-10 pr-10 rounded-2xl app-surface border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setOnlineResult(null);
                  setOnlineError(null);
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl app-text-muted"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate('qr')}
            className="min-h-[48px] min-w-[48px] rounded-2xl app-surface border app-border flex items-center justify-center app-primary-text active:scale-95 transition shrink-0"
            aria-label="Open QR Scanner"
            title="QR Stock & Billing Scanner"
          >
            <QrCode className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigate('disease-scanner')}
            className="min-h-[48px] min-w-[48px] rounded-2xl app-primary-bg flex items-center justify-center active:scale-95 transition shrink-0"
            aria-label="Open Crop Disease Camera"
            title="Crop Disease & Pest Photo Scanner"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>

        {/* Live Local Results + Online Agronomy Search Action */}
        {trimmedQuery && localMatches && (
          <div className="rounded-2xl app-surface border app-border p-3.5 space-y-3 shadow-sm">
            <button
              type="button"
              onClick={handleOnlineSearch}
              disabled={onlineLoading}
              className="w-full min-h-[48px] px-4 rounded-xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60"
            >
              {onlineLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Globe className="w-4 h-4" />
              )}
              <span className="truncate">
                {onlineLoading ? 'Searching Indian agronomy...' : `Search Online for "${query.trim()}"`}
              </span>
            </button>

            {onlineError && (
              <div className="rounded-xl badge-danger p-3 text-xs font-medium">{onlineError}</div>
            )}

            {topicSuggestions.length > 0 && (
              <div>
                <p className="text-[11px] font-bold app-text-muted mb-1.5">
                  Related Suggestions (Tap to fill)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {topicSuggestions.map((s) => (
                    <button
                      key={`${s.kind}-${s.label}`}
                      type="button"
                      onClick={() => setQuery(s.queryText)}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl app-surface-variant border app-border text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition"
                    >
                      <span>{s.label}</span>
                      <span className="text-[10px] app-text-muted">· {s.kind}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {localMatches.total === 0 ? (
              <p className="text-xs app-text-muted text-center py-2">
                No local records match &ldquo;{query.trim()}&rdquo; yet. Tap above to look up Indian agronomy info online.
              </p>
            ) : (
              <div className="space-y-3">
                {localMatches.products.length > 0 && (
                  <div>
                    <p className="text-xs font-bold app-text-muted mb-1.5">Products ({localMatches.products.length})</p>
                    <div className="divide-y divide-[var(--outline)]/50">
                      {localMatches.products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => navigate('products', { initialProductId: p.id })}
                          className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:opacity-80"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{p.tradeName}</p>
                            <p className="text-xs app-text-muted truncate">
                              {[p.company, p.chemicalComposition].filter(Boolean).join(' · ') || p.category}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-bold font-mono-num">{formatCurrency(p.sellingPrice)}</p>
                            <p className="text-[11px] app-text-muted font-mono-num">Qty {p.stockQuantity}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {localMatches.customers.length > 0 && (
                  <div>
                    <p className="text-xs font-bold app-text-muted mb-1.5">Customers ({localMatches.customers.length})</p>
                    <div className="divide-y divide-[var(--outline)]/50">
                      {localMatches.customers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => navigate('customers')}
                          className="w-full py-2.5 flex items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{c.name}</p>
                            <p className="text-xs app-text-muted truncate">
                              {[c.village, c.phoneNumber].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 app-text-muted shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {localMatches.combinations.length > 0 && (
                  <div>
                    <p className="text-xs font-bold app-text-muted mb-1.5">Chemical Mixes ({localMatches.combinations.length})</p>
                    <div className="divide-y divide-[var(--outline)]/50">
                      {localMatches.combinations.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => navigate('chemical-mixes')}
                          className="w-full py-2.5 flex items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{m.productNames}</p>
                            <p className="text-xs app-text-muted truncate">
                              {[m.targetPestOrDisease, m.dosagePerLitre].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 app-text-muted shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(localMatches.crops.length > 0 || localMatches.pests.length > 0) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {localMatches.crops.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => navigate('crops')}
                        className="text-xs font-medium px-3 py-1.5 rounded-xl app-surface-variant border app-border"
                      >
                        Crop: {c.name}
                      </button>
                    ))}
                    {localMatches.pests.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => navigate('pests')}
                        className="text-xs font-medium px-3 py-1.5 rounded-xl app-surface-variant border app-border"
                      >
                        {p.recordType}: {p.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3) Live Weather-Aware Spray Advisory Banner */}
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

      {/* Online Agronomy Result Modal */}
      <ModalSheet
        open={!!onlineResult}
        onClose={() => setOnlineResult(null)}
        title={onlineResult?.title || 'Online Agronomy Info'}
        subtitle={onlineResult ? `${onlineResult.company} · ${onlineResult.category}` : undefined}
      >
        {onlineResult && (
          <div className="space-y-4 text-sm">
            <div className="rounded-2xl app-surface-variant p-3.5 space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-xs app-text-muted">Chemical Composition</span>
                <span className="font-semibold text-right">{onlineResult.chemicalComposition || '—'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs app-text-muted">Dosage / Litre</span>
                <span className="font-semibold font-mono-num text-right">{onlineResult.dosagePerLitre || '—'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs app-text-muted">Dosage / Acre</span>
                <span className="font-semibold font-mono-num text-right">{onlineResult.dosagePerAcre || '—'}</span>
              </div>
            </div>

            <div>
              <p className="text-xs font-bold app-text-muted mb-1">Target Pests / Diseases</p>
              <p>{onlineResult.targetPestsOrDiseases}</p>
            </div>

            <div>
              <p className="text-xs font-bold app-text-muted mb-1">Compatible Crops</p>
              <p>{onlineResult.compatibleCrops}</p>
            </div>

            <div>
              <p className="text-xs font-bold app-text-muted mb-1">Agronomy Summary</p>
              <p className="leading-relaxed">{onlineResult.summary}</p>
            </div>

            <div className="rounded-2xl badge-warning p-3.5 text-xs leading-relaxed">
              <p className="font-bold mb-1">Safety & PHI Notes</p>
              <p>{onlineResult.safetyNotes}</p>
            </div>

            <button
              type="button"
              onClick={handleAddOnlineProduct}
              className="w-full min-h-[48px] rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Add to Shop Products</span>
            </button>
          </div>
        )}
      </ModalSheet>
    </div>
  );
};
