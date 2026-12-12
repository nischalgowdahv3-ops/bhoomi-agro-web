import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  clearAllShopRecords,
  deleteRecord,
  loadAllData,
  putManyRecords,
  putRecord,
  replaceCollectionRecords,
  restoreFullBackup,
  saveMeta,
} from '../db/database';
import { auth, googleProvider } from '../firebase';
import {
  atomicAdjustStockInCloud,
  atomicCheckoutSaleInCloud,
  fetchAllCloudCollections,
  mergeByUpdatedMillis,
  mergeStockLogsAppendOnly,
  pushManyDocsToCloud,
  sanitizeFirestoreDocId,
  subscribeRealtimeStockAndCounters,
  syncDeleteDoc,
  syncShopMetaToCloud,
  syncUpsertDoc,
  upsertCounterPresence,
  type SaleCheckoutItemInput,
  type SyncCollectionKey,
} from '../services/firestoreSync';
import { fetchWeatherAdvisory, type WeatherAdvisory } from '../services/weather';
import {
  createId,
  DEFAULT_SHOP_PROFILE,
  DEFAULT_THEME,
  DEFAULT_WEATHER_LOCATION,
  getExpiryStatus,
  UI_THEMES,
  type AppRoute,
  type ChemicalCombination,
  type CloudBackupMeta,
  type CombinationTableRecord,
  type CounterDevice,
  type Crop,
  type Customer,
  type FullShopBackup,
  type PestDisease,
  type Product,
  type ShopProfile,
  type SprayScheduleRecord,
  type StockLog,
  type StockMovementType,
  type ThemeId,
  type WeatherLocation,
} from '../types/models';

export interface ToastMessage {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

export interface RouteParams {
  openDiseaseCamera?: boolean;
  openDiseaseUpload?: boolean;
  prefillProduct?: Partial<Product>;
  initialProductId?: string;
  initialSearch?: string;
}

export type CloudSyncStatus = 'signed_out' | 'connecting' | 'synced' | 'error';

function detectDeviceEnvironment(): {
  platform: 'ios-pwa' | 'web';
  deviceModel: string;
  defaultCounterName: string;
} {
  if (typeof navigator === 'undefined') {
    return { platform: 'web', deviceModel: 'Web Browser', defaultCounterName: 'Web Counter' };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    (typeof window !== 'undefined' &&
      window.matchMedia?.('(display-mode: standalone)').matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

  if (isIOS) {
    const isIpad = /iPad/.test(ua) || navigator.platform === 'MacIntel';
    return {
      platform: 'ios-pwa',
      deviceModel: isIpad
        ? isStandalone
          ? 'iPad PWA'
          : 'iPad Safari'
        : isStandalone
        ? 'iPhone PWA'
        : 'iPhone Safari',
      defaultCounterName: isIpad ? 'iPad Counter' : 'iPhone Counter',
    };
  }
  if (/Android/i.test(ua)) {
    return {
      platform: 'web',
      deviceModel: isStandalone ? 'Android Web PWA' : 'Android Browser',
      defaultCounterName: 'Android Web Counter',
    };
  }
  return {
    platform: 'web',
    deviceModel: /Mac/i.test(ua)
      ? 'Mac Browser'
      : /Windows/i.test(ua)
      ? 'Windows Browser'
      : 'Desktop Browser',
    defaultCounterName: 'Web Counter',
  };
}

function getOrCreateCounterDeviceId(platform: 'ios-pwa' | 'web'): string {
  const key = 'bhoomi_counter_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{4,128}$/.test(existing)) {
      return existing;
    }
    const prefix = platform === 'ios-pwa' ? 'ios' : 'web';
    const created = sanitizeFirestoreDocId(`${prefix}_${createId('ctr')}`, prefix);
    localStorage.setItem(key, created);
    return created;
  } catch {
    return sanitizeFirestoreDocId(`${platform}_${Date.now()}`, 'ctr');
  }
}

function formatLatestStockSummary(log: StockLog | undefined): string | null {
  if (!log) return null;
  const reasonMatch = log.reason.match(/^\[([^\]]+)\]/);
  const actor =
    reasonMatch?.[1]?.trim() ||
    (log.performedByEmail ? log.performedByEmail.split('@')[0] : 'Counter');
  const deltaStr = log.quantityDelta > 0 ? `+${log.quantityDelta}` : String(log.quantityDelta);
  return `${actor}: ${log.productName} (${deltaStr} → ${log.newQuantity})`;
}

interface AppContextValue {
  ready: boolean;
  route: AppRoute;
  routeParams: RouteParams;
  navigate: (route: AppRoute, params?: RouteParams) => void;
  // Auth & Live Multi-Counter Sync
  authReady: boolean;
  firebaseUser: User | null;
  cloudSyncStatus: CloudSyncStatus;
  cloudSyncError: string | null;
  lastSyncedMillis: number | null;
  counters: CounterDevice[];
  activeCounters: CounterDevice[];
  counterDeviceId: string;
  counterName: string;
  counterPlatform: 'ios-pwa' | 'web';
  latestStockSummary: string | null;
  autoBackupEnabled: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  updateCounterName: (name: string) => Promise<void>;
  setAutoBackupEnabled: (enabled: boolean) => Promise<void>;
  pushLocalRecordsToCloud: () => Promise<void>;
  backupAllToCloud: () => Promise<void>;
  restoreAllFromCloud: () => Promise<void>;
  twoWaySyncCloud: () => Promise<void>;
  // Data
  shopProfile: ShopProfile;
  weatherLocation: WeatherLocation;
  theme: ThemeId;
  cloudMeta: CloudBackupMeta;
  customers: Customer[];
  products: Product[];
  crops: Crop[];
  pests: PestDisease[];
  combinations: ChemicalCombination[];
  stockLogs: StockLog[];
  combinationTables: CombinationTableRecord[];
  spraySchedules: SprayScheduleRecord[];
  // Computed metrics
  lowStockProducts: Product[];
  expiringProducts: Product[];
  dueSchedulesCount: number;
  // Weather
  weather: WeatherAdvisory | null;
  weatherLoading: boolean;
  weatherError: string | null;
  refreshWeather: (loc?: WeatherLocation) => Promise<void>;
  // Mutations
  setTheme: (theme: ThemeId) => Promise<void>;
  updateShopProfile: (profile: ShopProfile) => Promise<void>;
  updateWeatherLocation: (loc: WeatherLocation) => Promise<void>;
  updateCloudMeta: (meta: CloudBackupMeta) => Promise<void>;
  saveCustomer: (c: Customer) => Promise<void>;
  removeCustomer: (id: string) => Promise<void>;
  saveProduct: (p: Product, silent?: boolean) => Promise<void>;
  removeProduct: (id: string) => Promise<void>;
  adjustProductStock: (
    productId: string,
    movementType: StockMovementType,
    quantity: number,
    reason: string
  ) => Promise<Product | null>;
  checkoutSaleCart: (
    items: SaleCheckoutItemInput[],
    customerName: string
  ) => Promise<boolean>;
  saveCrop: (c: Crop) => Promise<void>;
  removeCrop: (id: string) => Promise<void>;
  savePest: (p: PestDisease) => Promise<void>;
  removePest: (id: string) => Promise<void>;
  saveCombination: (c: ChemicalCombination) => Promise<void>;
  removeCombination: (id: string) => Promise<void>;
  saveCombinationTable: (t: CombinationTableRecord) => Promise<void>;
  removeCombinationTable: (id: string) => Promise<void>;
  saveSpraySchedule: (s: SprayScheduleRecord) => Promise<void>;
  removeSpraySchedule: (id: string) => Promise<void>;
  bulkImportRecords: (
    store: 'customers' | 'products' | 'crops' | 'pests' | 'combinations',
    records: unknown[]
  ) => Promise<void>;
  exportFullBackupObject: () => FullShopBackup;
  importFullBackupObject: (backup: FullShopBackup) => Promise<void>;
  resetAllData: () => Promise<void>;
  // Toasts
  toasts: ToastMessage[];
  showToast: (message: string, variant?: ToastMessage['variant']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const deviceEnv = useMemo(() => detectDeviceEnvironment(), []);
  const counterDeviceId = useMemo(
    () => getOrCreateCounterDeviceId(deviceEnv.platform),
    [deviceEnv.platform]
  );

  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<AppRoute>('home');
  const [routeParams, setRouteParams] = useState<RouteParams>({});

  // Firebase Auth & Live Multi-Counter State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('signed_out');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [lastSyncedMillis, setLastSyncedMillis] = useState<number | null>(null);
  const [counters, setCounters] = useState<CounterDevice[]>([]);

  const [shopProfile, setShopProfile] = useState<ShopProfile>(DEFAULT_SHOP_PROFILE);
  const [weatherLocation, setWeatherLocation] = useState<WeatherLocation>(DEFAULT_WEATHER_LOCATION);
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [cloudMeta, setCloudMeta] = useState<CloudBackupMeta>({
    lastBackupMillis: null,
    accountEmail: '',
    deviceLabel: deviceEnv.defaultCounterName,
    autoBackup: true,
    counterDeviceId,
  });

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [pests, setPests] = useState<PestDisease[]>([]);
  const [combinations, setCombinations] = useState<ChemicalCombination[]>([]);
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [combinationTables, setCombinationTables] = useState<CombinationTableRecord[]>([]);
  const [spraySchedules, setSpraySchedules] = useState<SprayScheduleRecord[]>([]);

  const [weather, setWeather] = useState<WeatherAdvisory | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const counterName =
    cloudMeta.deviceLabel && cloudMeta.deviceLabel !== 'This Device'
      ? cloudMeta.deviceLabel
      : deviceEnv.defaultCounterName;
  const autoBackupEnabled = cloudMeta.autoBackup !== false;

  const counterNameRef = useRef(counterName);
  useEffect(() => {
    counterNameRef.current = counterName;
  }, [counterName]);

  const showToast = useCallback((message: string, variant: ToastMessage['variant'] = 'success') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((nextRoute: AppRoute, params: RouteParams = {}) => {
    setRoute(nextRoute);
    setRouteParams(params);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  // Apply CSS theme variables
  useEffect(() => {
    const cfg = UI_THEMES[theme] || UI_THEMES.Cream;
    const root = document.documentElement;
    root.style.setProperty('--bg', cfg.bg);
    root.style.setProperty('--surface', cfg.surface);
    root.style.setProperty('--surface-variant', cfg.surfaceVariant);
    root.style.setProperty('--outline', cfg.outline);
    root.style.setProperty('--primary', cfg.primary);
    root.style.setProperty('--primary-text', cfg.primaryText);
    root.style.setProperty('--text', cfg.text);
    root.style.setProperty('--text-muted', cfg.textMuted);
    if (cfg.isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.getElementById('theme-color-meta');
    if (metaTheme) {
      metaTheme.setAttribute('content', cfg.bg);
    }
  }, [theme]);

  const refreshWeather = useCallback(
    async (loc?: WeatherLocation) => {
      const target = loc || weatherLocation;
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const adv = await fetchWeatherAdvisory(target);
        setWeather(adv);
      } catch (err) {
        setWeatherError(err instanceof Error ? err.message : 'Unable to fetch weather.');
      } finally {
        setWeatherLoading(false);
      }
    },
    [weatherLocation]
  );

  // Initial load from IndexedDB (offline-first cache)
  useEffect(() => {
    let active = true;
    loadAllData().then((data) => {
      if (!active) return;
      setShopProfile(data.shopProfile);
      setWeatherLocation(data.weatherLocation);
      setThemeState(data.theme);
      setCloudMeta({
        ...data.cloudMeta,
        deviceLabel:
          data.cloudMeta.deviceLabel && data.cloudMeta.deviceLabel !== 'This Device'
            ? data.cloudMeta.deviceLabel
            : deviceEnv.defaultCounterName,
        autoBackup: data.cloudMeta.autoBackup !== false,
        counterDeviceId,
      });
      setCustomers(data.customers);
      setProducts(data.products);
      setCrops(data.crops);
      setPests(data.pests);
      setCombinations(data.combinations);
      setStockLogs(data.stockLogs);
      setCombinationTables(data.combinationTables);
      setSpraySchedules(data.spraySchedules);
      setReady(true);
      refreshWeather(data.weatherLocation);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setCloudMeta((prev) => {
          const next = { ...prev, accountEmail: user.email || prev.accountEmail };
          saveMeta('cloudMeta', next).catch(() => {});
          return next;
        });
      } else {
        setCloudSyncStatus('signed_out');
        setCloudSyncError(null);
        setCounters([]);
      }
    });
    return unsub;
  }, []);

  const uid = firebaseUser?.uid ?? null;

  // Real-time multi-counter listeners (products, stockLogs, counters) + initial non-realtime pull + 60s counter heartbeat
  useEffect(() => {
    if (!authReady || !uid) return;

    let disposed = false;
    setCloudSyncStatus('connecting');
    setCloudSyncError(null);

    const unsubscribe = subscribeRealtimeStockAndCounters(uid, {
      onProducts: (items) => {
        setProducts(items);
        replaceCollectionRecords('products', items).catch(() => {});
      },
      onStockLogs: (items) => {
        setStockLogs(items);
        replaceCollectionRecords('stockLogs', items).catch(() => {});
      },
      onCounters: (items) => {
        setCounters(items);
      },
      onSyncActivity: () => {
        setCloudSyncStatus('synced');
        setCloudSyncError(null);
        setLastSyncedMillis(Date.now());
      },
      onSyncError: (errMsg) => {
        setCloudSyncStatus('error');
        setCloudSyncError(errMsg);
      },
    });

    // Register counter ONLINE immediately and refresh every 60s
    const sendHeartbeat = (status: 'ONLINE' | 'OFFLINE') => {
      upsertCounterPresence(
        uid,
        counterDeviceId,
        counterNameRef.current,
        deviceEnv.deviceModel,
        deviceEnv.platform,
        status
      ).catch((err) => {
        if (status === 'ONLINE' && !disposed) {
          setCloudSyncError(err instanceof Error ? err.message : 'Counter presence sync failed');
        }
      });
    };

    sendHeartbeat('ONLINE');
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat('ONLINE');
      }
    }, 60_000);

    const onVisibility = () => {
      sendHeartbeat(document.visibilityState === 'visible' ? 'ONLINE' : 'OFFLINE');
    };
    const onPageHide = () => {
      sendHeartbeat('OFFLINE');
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    // One-time initial load of the remaining collections (shopMeta, customers, crops, pests, combinations, combinationTables, spraySchedules)
    fetchAllCloudCollections(uid)
      .then((snap) => {
        if (disposed) return;
        if (snap.shopProfile) {
          setShopProfile((prev) => {
            const mergedProfile: ShopProfile = {
              ...snap.shopProfile!,
              shopLogo: prev.shopLogo,
            };
            saveMeta('shopProfile', mergedProfile).catch(() => {});
            return mergedProfile;
          });
        }
        if (snap.customers.length > 0) {
          setCustomers(snap.customers);
          replaceCollectionRecords('customers', snap.customers).catch(() => {});
        }
        if (snap.crops.length > 0) {
          setCrops(snap.crops);
          replaceCollectionRecords('crops', snap.crops).catch(() => {});
        }
        if (snap.pests.length > 0) {
          setPests(snap.pests);
          replaceCollectionRecords('pests', snap.pests).catch(() => {});
        }
        if (snap.combinations.length > 0) {
          setCombinations(snap.combinations);
          replaceCollectionRecords('combinations', snap.combinations).catch(() => {});
        }
        if (snap.combinationTables.length > 0) {
          setCombinationTables(snap.combinationTables);
          replaceCollectionRecords('combinationTables', snap.combinationTables).catch(() => {});
        }
        if (snap.spraySchedules.length > 0) {
          setSpraySchedules(snap.spraySchedules);
          replaceCollectionRecords('spraySchedules', snap.spraySchedules).catch(() => {});
        }
      })
      .catch((err) => {
        if (!disposed) {
          setCloudSyncStatus('error');
          setCloudSyncError(err instanceof Error ? err.message : 'Initial cloud pull failed');
        }
      });

    return () => {
      disposed = true;
      window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      unsubscribe();
    };
  }, [authReady, uid, counterDeviceId, deviceEnv.deviceModel, deviceEnv.platform]);

  useEffect(() => {
    getRedirectResult(auth)
      .then((cred) => {
        if (cred?.user) {
          showToast(
            `Signed in as ${cred.user.email || cred.user.displayName} — live sync active`
          );
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        if (msg && !msg.includes('popup-closed-by-user')) {
          showToast(msg, 'error');
        }
      });
  }, [showToast]);

  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      showToast(`Signed in as ${cred.user.email || cred.user.displayName} — live sync active`);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          showToast(
            redirectErr instanceof Error ? redirectErr.message : 'Google Sign-In redirect failed.',
            'error'
          );
          return;
        }
      }

      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        showToast(
          `Add "${window.location.hostname}" to Firebase Auth Authorized Domains first.`,
          'error'
        );
        return;
      }

      if (!msg.includes('popup-closed-by-user')) {
        showToast(msg, 'error');
      }
    }
  }, [showToast]);

  const signOutGoogle = useCallback(async () => {
    try {
      if (uid) {
        // Mark this counter OFFLINE before signing out
        await upsertCounterPresence(
          uid,
          counterDeviceId,
          counterNameRef.current,
          deviceEnv.deviceModel,
          deviceEnv.platform,
          'OFFLINE'
        ).catch(() => {});
      }
      await signOut(auth);
      showToast('Signed out of Cloud Sync (local offline data kept)', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-out failed', 'error');
    }
  }, [uid, counterDeviceId, deviceEnv.deviceModel, deviceEnv.platform, showToast]);

  const updateCloudMeta = useCallback(async (meta: CloudBackupMeta) => {
    setCloudMeta(meta);
    await saveMeta('cloudMeta', meta);
  }, []);

  const updateCounterName = useCallback(
    async (name: string) => {
      const cleaned = name.trim().slice(0, 80) || deviceEnv.defaultCounterName;
      const nextMeta: CloudBackupMeta = {
        ...cloudMeta,
        deviceLabel: cleaned,
        counterDeviceId,
      };
      setCloudMeta(nextMeta);
      await saveMeta('cloudMeta', nextMeta);
      if (uid) {
        try {
          await upsertCounterPresence(
            uid,
            counterDeviceId,
            cleaned,
            deviceEnv.deviceModel,
            deviceEnv.platform,
            'ONLINE'
          );
        } catch (err) {
          setCloudSyncError(err instanceof Error ? err.message : 'Counter update failed');
        }
      }
      showToast(`Counter renamed to "${cleaned}"`);
    },
    [uid, cloudMeta, counterDeviceId, deviceEnv, showToast]
  );

  const setAutoBackupEnabled = useCallback(
    async (enabled: boolean) => {
      const nextMeta: CloudBackupMeta = { ...cloudMeta, autoBackup: enabled };
      setCloudMeta(nextMeta);
      await saveMeta('cloudMeta', nextMeta);
      showToast(enabled ? 'Auto-Backup enabled' : 'Auto-Backup paused (manual sync only)', 'info');
    },
    [cloudMeta, showToast]
  );

  // Full 9-Collection Backup Now
  const backupAllToCloud = useCallback(async () => {
    if (!uid) {
      showToast('Sign in with Google first to back up to cloud', 'info');
      return;
    }
    try {
      await Promise.all([
        syncShopMetaToCloud(uid, shopProfile, counterNameRef.current),
        pushManyDocsToCloud(uid, 'customers', customers),
        pushManyDocsToCloud(uid, 'products', products),
        pushManyDocsToCloud(uid, 'crops', crops),
        pushManyDocsToCloud(uid, 'pests', pests),
        pushManyDocsToCloud(uid, 'combinations', combinations),
        pushManyDocsToCloud(uid, 'combinationTables', combinationTables),
        pushManyDocsToCloud(uid, 'spraySchedules', spraySchedules),
        pushManyDocsToCloud(uid, 'stockLogs', stockLogs),
      ]);
      const now = Date.now();
      setLastSyncedMillis(now);
      setCloudSyncStatus('synced');
      setCloudSyncError(null);
      const nextMeta = { ...cloudMeta, lastBackupMillis: now };
      setCloudMeta(nextMeta);
      await saveMeta('cloudMeta', nextMeta);
      showToast('Full 9-collection backup completed to Cloud');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud backup failed';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      showToast(msg, 'error');
    }
  }, [
    uid,
    shopProfile,
    customers,
    products,
    crops,
    pests,
    combinations,
    combinationTables,
    spraySchedules,
    stockLogs,
    cloudMeta,
    showToast,
  ]);

  // Full 9-Collection Restore from Cloud
  const restoreAllFromCloud = useCallback(async () => {
    if (!uid) {
      showToast('Sign in with Google first to restore from cloud', 'info');
      return;
    }
    try {
      const snap = await fetchAllCloudCollections(uid);
      if (snap.shopProfile) {
        const nextProfile: ShopProfile = { ...snap.shopProfile, shopLogo: shopProfile.shopLogo };
        setShopProfile(nextProfile);
        await saveMeta('shopProfile', nextProfile);
      }
      setCustomers(snap.customers);
      setProducts(snap.products);
      setCrops(snap.crops);
      setPests(snap.pests);
      setCombinations(snap.combinations);
      setCombinationTables(snap.combinationTables);
      setSpraySchedules(snap.spraySchedules);
      setStockLogs(snap.stockLogs);

      await Promise.all([
        replaceCollectionRecords('customers', snap.customers),
        replaceCollectionRecords('products', snap.products),
        replaceCollectionRecords('crops', snap.crops),
        replaceCollectionRecords('pests', snap.pests),
        replaceCollectionRecords('combinations', snap.combinations),
        replaceCollectionRecords('combinationTables', snap.combinationTables),
        replaceCollectionRecords('spraySchedules', snap.spraySchedules),
        replaceCollectionRecords('stockLogs', snap.stockLogs),
      ]);

      setLastSyncedMillis(Date.now());
      setCloudSyncStatus('synced');
      setCloudSyncError(null);
      showToast(
        `Restored ${snap.products.length} products, ${snap.customers.length} customers & all shop data from Cloud`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud restore failed';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      showToast(msg, 'error');
    }
  }, [uid, shopProfile.shopLogo, showToast]);

  // Two-Way Sync (Merge newest-wins across all 9 collections + Backup newer local changes)
  const twoWaySyncCloud = useCallback(async () => {
    if (!uid) {
      showToast('Sign in with Google first for Two-Way Sync', 'info');
      return;
    }
    try {
      const cloud = await fetchAllCloudCollections(uid);

      const mCustomers = mergeByUpdatedMillis(customers, cloud.customers);
      const mProducts = mergeByUpdatedMillis(products, cloud.products);
      const mCrops = mergeByUpdatedMillis(crops, cloud.crops);
      const mPests = mergeByUpdatedMillis(pests, cloud.pests);
      const mCombinations = mergeByUpdatedMillis(combinations, cloud.combinations);
      const mTables = mergeByUpdatedMillis(combinationTables, cloud.combinationTables);
      const mSchedules = mergeByUpdatedMillis(spraySchedules, cloud.spraySchedules);
      const mLogs = mergeStockLogsAppendOnly(stockLogs, cloud.stockLogs);

      const mergedProfile: ShopProfile =
        cloud.shopProfile && cloud.shopProfile.updatedAtMillis > shopProfile.updatedAtMillis
          ? { ...cloud.shopProfile, shopLogo: shopProfile.shopLogo }
          : shopProfile;

      // Update local state & IndexedDB
      setShopProfile(mergedProfile);
      setCustomers(mCustomers.merged);
      setProducts(mProducts.merged);
      setCrops(mCrops.merged);
      setPests(mPests.merged);
      setCombinations(mCombinations.merged);
      setCombinationTables(mTables.merged);
      setSpraySchedules(
        [...mSchedules.merged].sort((a, b) => a.nextSprayDateMillis - b.nextSprayDateMillis)
      );
      setStockLogs(mLogs.merged);

      await Promise.all([
        saveMeta('shopProfile', mergedProfile),
        replaceCollectionRecords('customers', mCustomers.merged),
        replaceCollectionRecords('products', mProducts.merged),
        replaceCollectionRecords('crops', mCrops.merged),
        replaceCollectionRecords('pests', mPests.merged),
        replaceCollectionRecords('combinations', mCombinations.merged),
        replaceCollectionRecords('combinationTables', mTables.merged),
        replaceCollectionRecords('spraySchedules', mSchedules.merged),
        replaceCollectionRecords('stockLogs', mLogs.merged),
      ]);

      // Push newer local changes + missing append-only logs to cloud
      await Promise.all([
        (!cloud.shopProfile || shopProfile.updatedAtMillis >= cloud.shopProfile.updatedAtMillis)
          ? syncShopMetaToCloud(uid, mergedProfile, counterNameRef.current)
          : Promise.resolve(),
        pushManyDocsToCloud(uid, 'customers', mCustomers.localNewer),
        pushManyDocsToCloud(uid, 'products', mProducts.localNewer),
        pushManyDocsToCloud(uid, 'crops', mCrops.localNewer),
        pushManyDocsToCloud(uid, 'pests', mPests.localNewer),
        pushManyDocsToCloud(uid, 'combinations', mCombinations.localNewer),
        pushManyDocsToCloud(uid, 'combinationTables', mTables.localNewer),
        pushManyDocsToCloud(uid, 'spraySchedules', mSchedules.localNewer),
        pushManyDocsToCloud(uid, 'stockLogs', mLogs.localMissingInCloud),
      ]);

      const now = Date.now();
      setLastSyncedMillis(now);
      setCloudSyncStatus('synced');
      setCloudSyncError(null);
      const nextMeta = { ...cloudMeta, lastBackupMillis: now };
      setCloudMeta(nextMeta);
      await saveMeta('cloudMeta', nextMeta);
      showToast('Two-Way Sync Merge & Backup complete across all 9 collections');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Two-Way Sync failed';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      showToast(msg, 'error');
    }
  }, [
    uid,
    shopProfile,
    customers,
    products,
    crops,
    pests,
    combinations,
    combinationTables,
    spraySchedules,
    stockLogs,
    cloudMeta,
    showToast,
  ]);

  const syncSafeWrite = useCallback(
    async (col: SyncCollectionKey, docId: string, record: unknown, forceRealtime = false) => {
      if (!uid) return;
      if (!forceRealtime && !autoBackupEnabled) return;
      try {
        await syncUpsertDoc(uid, col, docId, record);
        setLastSyncedMillis(Date.now());
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud write failed';
        setCloudSyncStatus('error');
        setCloudSyncError(msg);
      }
    },
    [uid, autoBackupEnabled]
  );

  const syncSafeDelete = useCallback(
    async (col: SyncCollectionKey, docId: string, forceRealtime = false) => {
      if (!uid) return;
      if (!forceRealtime && !autoBackupEnabled) return;
      try {
        await syncDeleteDoc(uid, col, docId);
        setLastSyncedMillis(Date.now());
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud delete failed';
        setCloudSyncStatus('error');
        setCloudSyncError(msg);
      }
    },
    [uid, autoBackupEnabled]
  );

  const setTheme = useCallback(
    async (next: ThemeId) => {
      setThemeState(next);
      await saveMeta('theme', next);
      showToast(`Theme switched to ${next}`);
    },
    [showToast]
  );

  const updateShopProfile = useCallback(
    async (profile: ShopProfile) => {
      const updated = { ...profile, updatedAtMillis: Date.now() };
      setShopProfile(updated);
      await saveMeta('shopProfile', updated);
      if (uid && autoBackupEnabled) {
        try {
          await syncShopMetaToCloud(uid, updated, counterNameRef.current);
          setLastSyncedMillis(Date.now());
        } catch (err) {
          setCloudSyncStatus('error');
          setCloudSyncError(err instanceof Error ? err.message : 'Shop profile cloud sync failed');
        }
      }
      showToast('Shop profile saved');
    },
    [uid, autoBackupEnabled, showToast]
  );

  const updateWeatherLocation = useCallback(
    async (loc: WeatherLocation) => {
      setWeatherLocation(loc);
      await saveMeta('weatherLocation', loc);
      showToast(`Weather location set to ${loc.name}`);
      await refreshWeather(loc);
    },
    [refreshWeather, showToast]
  );

  const saveCustomer = useCallback(
    async (c: Customer) => {
      const safe: Customer = { ...c, id: sanitizeFirestoreDocId(c.id, 'cust') };
      await putRecord('customers', safe);
      setCustomers((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        const list = exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
        return list.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
      });
      await syncSafeWrite('customers', safe.id, safe);
      showToast(`Customer "${safe.name}" saved`);
    },
    [syncSafeWrite, showToast]
  );

  const removeCustomer = useCallback(
    async (id: string) => {
      await deleteRecord('customers', id);
      setCustomers((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('customers', id);
      showToast('Customer deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const saveProduct = useCallback(
    async (p: Product, silent = false) => {
      const safe: Product = { ...p, id: sanitizeFirestoreDocId(p.id, 'prod') };
      await putRecord('products', safe);
      setProducts((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        const list = exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
        return list.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
      });
      // Always push product changes live when signed in for multi-counter accuracy
      await syncSafeWrite('products', safe.id, safe, true);
      if (!silent) showToast(`Product "${safe.tradeName}" saved`);
    },
    [syncSafeWrite, showToast]
  );

  const removeProduct = useCallback(
    async (id: string) => {
      await deleteRecord('products', id);
      setProducts((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('products', id, true);
      showToast('Product deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  // Atomic multi-counter stock adjustment (Firestore runTransaction when signed in)
  const adjustProductStock = useCallback(
    async (
      productId: string,
      movementType: StockMovementType,
      quantity: number,
      reason: string
    ): Promise<Product | null> => {
      const target = products.find((p) => p.id === productId);
      if (!target) return null;

      const performer =
        firebaseUser?.email || cloudMeta.accountEmail || shopProfile.ownerName || 'Shop Owner';

      if (uid) {
        try {
          const { updatedProduct, stockLog } = await atomicAdjustStockInCloud(
            uid,
            target,
            movementType,
            quantity,
            reason,
            performer,
            counterNameRef.current
          );
          await Promise.all([
            putRecord('products', updatedProduct),
            putRecord('stockLogs', stockLog),
          ]);
          setProducts((prev) => prev.map((x) => (x.id === updatedProduct.id ? updatedProduct : x)));
          setStockLogs((prev) => [stockLog, ...prev.filter((l) => l.id !== stockLog.id)]);
          setLastSyncedMillis(Date.now());
          return updatedProduct;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Stock adjustment failed';
          if (msg.startsWith('Insufficient live stock')) {
            showToast(msg, 'error');
            return null;
          }
          setCloudSyncStatus('error');
          setCloudSyncError(msg);
          showToast(msg, 'error');
          return null;
        }
      }

      // Offline-only local fallback
      const prevQty = target.stockQuantity;
      let newQty = prevQty;
      let delta = 0;

      if (movementType === 'STOCK_IN') {
        delta = Math.round(Math.abs(quantity));
        newQty = prevQty + delta;
      } else if (movementType === 'STOCK_OUT') {
        const reqOut = Math.round(Math.abs(quantity));
        if (prevQty < reqOut) {
          showToast(`Only ${prevQty} unit(s) of "${target.tradeName}" in stock.`, 'error');
          return null;
        }
        delta = -reqOut;
        newQty = prevQty - reqOut;
      } else {
        newQty = Math.max(0, Math.round(quantity));
        delta = newQty - prevQty;
      }

      const now = Date.now();
      const updatedProduct: Product = {
        ...target,
        stockQuantity: newQty,
        updatedAtMillis: now,
      };
      const log: StockLog = {
        id: sanitizeFirestoreDocId(createId('log'), 'log'),
        productId: target.id,
        productName: target.tradeName,
        movementType,
        quantityDelta: delta,
        previousQuantity: prevQty,
        newQuantity: newQty,
        reason: `[${counterNameRef.current}] ${reason.trim() || movementType.replace('_', ' ')}`,
        performedByEmail: performer,
        createdAtMillis: now,
      };

      await Promise.all([putRecord('products', updatedProduct), putRecord('stockLogs', log)]);
      setProducts((prev) => prev.map((x) => (x.id === productId ? updatedProduct : x)));
      setStockLogs((prev) => [log, ...prev]);
      return updatedProduct;
    },
    [uid, products, firebaseUser?.email, cloudMeta.accountEmail, shopProfile.ownerName, showToast]
  );

  // Atomic multi-item Customer Sale Bill checkout (prevents overselling across counters!)
  const checkoutSaleCart = useCallback(
    async (items: SaleCheckoutItemInput[], customerName: string): Promise<boolean> => {
      if (!items.length) return false;
      const performer =
        firebaseUser?.email || cloudMeta.accountEmail || shopProfile.ownerName || 'Shop Owner';

      if (uid) {
        try {
          const { updatedProducts, stockLogs: createdLogs } = await atomicCheckoutSaleInCloud(
            uid,
            items,
            customerName,
            performer,
            counterNameRef.current
          );
          await Promise.all([
            putManyRecords('products', updatedProducts),
            putManyRecords('stockLogs', createdLogs),
          ]);
          const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
          setProducts((prev) => prev.map((p) => updatedMap.get(p.id) || p));
          setStockLogs((prev) => {
            const newIds = new Set(createdLogs.map((l) => l.id));
            return [...createdLogs, ...prev.filter((l) => !newIds.has(l.id))];
          });
          setLastSyncedMillis(Date.now());
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Checkout failed';
          if (!msg.startsWith('Oversell prevented')) {
            setCloudSyncStatus('error');
            setCloudSyncError(msg);
          }
          showToast(msg, 'error');
          return false;
        }
      }

      // Offline-only local checkout with oversell check
      for (const item of items) {
        const live = products.find((p) => p.id === item.product.id);
        if (!live || live.stockQuantity < item.quantity) {
          showToast(
            `Oversell prevented: "${item.product.tradeName}" only has ${live?.stockQuantity ?? 0} in stock.`,
            'error'
          );
          return false;
        }
      }

      const now = Date.now();
      const updatedProducts: Product[] = [];
      const createdLogs: StockLog[] = [];
      for (const item of items) {
        const live = products.find((p) => p.id === item.product.id)!;
        const newQty = live.stockQuantity - item.quantity;
        updatedProducts.push({ ...live, stockQuantity: newQty, updatedAtMillis: now });
        createdLogs.push({
          id: sanitizeFirestoreDocId(createId('log'), 'log'),
          productId: live.id,
          productName: live.tradeName,
          movementType: 'STOCK_OUT',
          quantityDelta: -item.quantity,
          previousQuantity: live.stockQuantity,
          newQuantity: newQty,
          reason: `[${counterNameRef.current}] Sale (${customerName})`,
          performedByEmail: performer,
          createdAtMillis: now,
        });
      }

      await Promise.all([
        putManyRecords('products', updatedProducts),
        putManyRecords('stockLogs', createdLogs),
      ]);
      const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
      setProducts((prev) => prev.map((p) => updatedMap.get(p.id) || p));
      setStockLogs((prev) => [...createdLogs, ...prev]);
      return true;
    },
    [uid, products, firebaseUser?.email, cloudMeta.accountEmail, shopProfile.ownerName, showToast]
  );

  const saveCrop = useCallback(
    async (c: Crop) => {
      const safe: Crop = { ...c, id: sanitizeFirestoreDocId(c.id, 'crop') };
      await putRecord('crops', safe);
      setCrops((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        return exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
      });
      await syncSafeWrite('crops', safe.id, safe);
      showToast(`Crop "${safe.name}" saved`);
    },
    [syncSafeWrite, showToast]
  );

  const removeCrop = useCallback(
    async (id: string) => {
      await deleteRecord('crops', id);
      setCrops((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('crops', id);
      showToast('Crop deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const savePest = useCallback(
    async (p: PestDisease) => {
      const safe: PestDisease = { ...p, id: sanitizeFirestoreDocId(p.id, 'pest') };
      await putRecord('pests', safe);
      setPests((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        return exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
      });
      await syncSafeWrite('pests', safe.id, safe);
      showToast(`"${safe.name}" saved to Pest & Disease database`);
    },
    [syncSafeWrite, showToast]
  );

  const removePest = useCallback(
    async (id: string) => {
      await deleteRecord('pests', id);
      setPests((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('pests', id);
      showToast('Pest/Disease record deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const saveCombination = useCallback(
    async (c: ChemicalCombination) => {
      const safe: ChemicalCombination = { ...c, id: sanitizeFirestoreDocId(c.id, 'mix') };
      await putRecord('combinations', safe);
      setCombinations((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        return exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
      });
      await syncSafeWrite('combinations', safe.id, safe);
      showToast('Chemical mix saved');
    },
    [syncSafeWrite, showToast]
  );

  const removeCombination = useCallback(
    async (id: string) => {
      await deleteRecord('combinations', id);
      setCombinations((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('combinations', id);
      showToast('Chemical mix deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const saveCombinationTable = useCallback(
    async (t: CombinationTableRecord) => {
      const safe: CombinationTableRecord = { ...t, id: sanitizeFirestoreDocId(t.id, 'tbl') };
      await putRecord('combinationTables', safe);
      setCombinationTables((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        return exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
      });
      await syncSafeWrite('combinationTables', safe.id, safe);
      showToast(`Combination table for ${safe.cropName} — ${safe.diseaseName} saved`);
    },
    [syncSafeWrite, showToast]
  );

  const removeCombinationTable = useCallback(
    async (id: string) => {
      await deleteRecord('combinationTables', id);
      setCombinationTables((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('combinationTables', id);
      showToast('Combination table deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const saveSpraySchedule = useCallback(
    async (s: SprayScheduleRecord) => {
      const safe: SprayScheduleRecord = { ...s, id: sanitizeFirestoreDocId(s.id, 'sched') };
      await putRecord('spraySchedules', safe);
      setSpraySchedules((prev) => {
        const exists = prev.some((x) => x.id === safe.id);
        const list = exists ? prev.map((x) => (x.id === safe.id ? safe : x)) : [safe, ...prev];
        return list.sort((a, b) => a.nextSprayDateMillis - b.nextSprayDateMillis);
      });
      await syncSafeWrite('spraySchedules', safe.id, safe);
      showToast('Spray schedule saved');
    },
    [syncSafeWrite, showToast]
  );

  const removeSpraySchedule = useCallback(
    async (id: string) => {
      await deleteRecord('spraySchedules', id);
      setSpraySchedules((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('spraySchedules', id);
      showToast('Spray schedule deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const bulkImportRecords = useCallback(
    async (
      store: 'customers' | 'products' | 'crops' | 'pests' | 'combinations',
      records: unknown[]
    ) => {
      if (!records.length) return;
      if (store === 'customers') {
        const typed = (records as Customer[]).map((r) => ({
          ...r,
          id: sanitizeFirestoreDocId(r.id, 'cust'),
        }));
        await putManyRecords('customers', typed);
        setCustomers((prev) => [...typed, ...prev]);
        if (uid && autoBackupEnabled) await pushManyDocsToCloud(uid, 'customers', typed);
      } else if (store === 'products') {
        const typed = (records as Product[]).map((r) => ({
          ...r,
          id: sanitizeFirestoreDocId(r.id, 'prod'),
        }));
        await putManyRecords('products', typed);
        setProducts((prev) => [...typed, ...prev]);
        if (uid) await pushManyDocsToCloud(uid, 'products', typed);
      } else if (store === 'crops') {
        const typed = (records as Crop[]).map((r) => ({
          ...r,
          id: sanitizeFirestoreDocId(r.id, 'crop'),
        }));
        await putManyRecords('crops', typed);
        setCrops((prev) => [...typed, ...prev]);
        if (uid && autoBackupEnabled) await pushManyDocsToCloud(uid, 'crops', typed);
      } else if (store === 'pests') {
        const typed = (records as PestDisease[]).map((r) => ({
          ...r,
          id: sanitizeFirestoreDocId(r.id, 'pest'),
        }));
        await putManyRecords('pests', typed);
        setPests((prev) => [...typed, ...prev]);
        if (uid && autoBackupEnabled) await pushManyDocsToCloud(uid, 'pests', typed);
      } else if (store === 'combinations') {
        const typed = (records as ChemicalCombination[]).map((r) => ({
          ...r,
          id: sanitizeFirestoreDocId(r.id, 'mix'),
        }));
        await putManyRecords('combinations', typed);
        setCombinations((prev) => [...typed, ...prev]);
        if (uid && autoBackupEnabled) await pushManyDocsToCloud(uid, 'combinations', typed);
      }
      showToast(`Imported ${records.length} record${records.length === 1 ? '' : 's'} into ${store}`);
    },
    [uid, autoBackupEnabled, showToast]
  );

  const exportFullBackupObject = useCallback((): FullShopBackup => {
    return {
      version: 1,
      exportedAtMillis: Date.now(),
      shopProfile,
      weatherLocation,
      theme,
      customers,
      products,
      crops,
      pests,
      combinations,
      stockLogs,
      combinationTables,
      spraySchedules,
    };
  }, [
    shopProfile,
    weatherLocation,
    theme,
    customers,
    products,
    crops,
    pests,
    combinations,
    stockLogs,
    combinationTables,
    spraySchedules,
  ]);

  const importFullBackupObject = useCallback(
    async (backup: FullShopBackup) => {
      await restoreFullBackup(backup);
      const reloaded = await loadAllData();
      setShopProfile(reloaded.shopProfile);
      setWeatherLocation(reloaded.weatherLocation);
      setThemeState(reloaded.theme);
      setCustomers(reloaded.customers);
      setProducts(reloaded.products);
      setCrops(reloaded.crops);
      setPests(reloaded.pests);
      setCombinations(reloaded.combinations);
      setStockLogs(reloaded.stockLogs);
      setCombinationTables(reloaded.combinationTables);
      setSpraySchedules(reloaded.spraySchedules);

      if (uid) {
        await Promise.all([
          syncShopMetaToCloud(uid, reloaded.shopProfile, counterNameRef.current),
          pushManyDocsToCloud(uid, 'customers', reloaded.customers),
          pushManyDocsToCloud(uid, 'products', reloaded.products),
          pushManyDocsToCloud(uid, 'crops', reloaded.crops),
          pushManyDocsToCloud(uid, 'pests', reloaded.pests),
          pushManyDocsToCloud(uid, 'combinations', reloaded.combinations),
          pushManyDocsToCloud(uid, 'combinationTables', reloaded.combinationTables),
          pushManyDocsToCloud(uid, 'spraySchedules', reloaded.spraySchedules),
          pushManyDocsToCloud(uid, 'stockLogs', reloaded.stockLogs),
        ]);
      }
      showToast('Shop backup restored successfully');
    },
    [uid, showToast]
  );

  const resetAllData = useCallback(async () => {
    await clearAllShopRecords();
    setCustomers([]);
    setProducts([]);
    setCrops([]);
    setPests([]);
    setCombinations([]);
    setStockLogs([]);
    setCombinationTables([]);
    setSpraySchedules([]);
    showToast('All local shop records cleared', 'info');
  }, [showToast]);

  const activeCounters = useMemo(() => {
    const now = Date.now();
    return counters.filter(
      (c) => c.status === 'ONLINE' && now - c.lastActiveMillis < 5 * 60_000
    );
  }, [counters]);

  const latestStockSummary = useMemo(
    () => formatLatestStockSummary(stockLogs[0]),
    [stockLogs]
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockQuantity <= shopProfile.lowStockThreshold),
    [products, shopProfile.lowStockThreshold]
  );

  const expiringProducts = useMemo(
    () =>
      products.filter((p) => {
        const st = getExpiryStatus(p.expiryDate, shopProfile.expiryWarningDays);
        return st === 'expired' || st === 'expiring';
      }),
    [products, shopProfile.expiryWarningDays]
  );

  const dueSchedulesCount = useMemo(() => {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    return spraySchedules.filter(
      (s) => s.status === 'SCHEDULED' && s.nextSprayDateMillis <= endOfToday.getTime()
    ).length;
  }, [spraySchedules]);

  const value: AppContextValue = {
    ready,
    route,
    routeParams,
    navigate,
    authReady,
    firebaseUser,
    cloudSyncStatus,
    cloudSyncError,
    lastSyncedMillis,
    counters,
    activeCounters,
    counterDeviceId,
    counterName,
    counterPlatform: deviceEnv.platform,
    latestStockSummary,
    autoBackupEnabled,
    signInWithGoogle,
    signOutGoogle,
    updateCounterName,
    setAutoBackupEnabled,
    pushLocalRecordsToCloud: backupAllToCloud,
    backupAllToCloud,
    restoreAllFromCloud,
    twoWaySyncCloud,
    shopProfile,
    weatherLocation,
    theme,
    cloudMeta,
    customers,
    products,
    crops,
    pests,
    combinations,
    stockLogs,
    combinationTables,
    spraySchedules,
    lowStockProducts,
    expiringProducts,
    dueSchedulesCount,
    weather,
    weatherLoading,
    weatherError,
    refreshWeather,
    setTheme,
    updateShopProfile,
    updateWeatherLocation,
    updateCloudMeta,
    saveCustomer,
    removeCustomer,
    saveProduct,
    removeProduct,
    adjustProductStock,
    checkoutSaleCart,
    saveCrop,
    removeCrop,
    savePest,
    removePest,
    saveCombination,
    removeCombination,
    saveCombinationTable,
    removeCombinationTable,
    saveSpraySchedule,
    removeSpraySchedule,
    bulkImportRecords,
    exportFullBackupObject,
    importFullBackupObject,
    resetAllData,
    toasts,
    showToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
