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
  pushManyDocsToCloud,
  subscribeUserFirestore,
  syncDeleteDoc,
  syncShopMetaToCloud,
  syncUpsertDoc,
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

interface AppContextValue {
  ready: boolean;
  route: AppRoute;
  routeParams: RouteParams;
  navigate: (route: AppRoute, params?: RouteParams) => void;
  // Auth & Live Android Cloud Sync
  authReady: boolean;
  firebaseUser: User | null;
  cloudSyncStatus: CloudSyncStatus;
  cloudSyncError: string | null;
  lastSyncedMillis: number | null;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  pushLocalRecordsToCloud: () => Promise<void>;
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
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<AppRoute>('home');
  const [routeParams, setRouteParams] = useState<RouteParams>({});

  // Firebase Auth & Sync State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('signed_out');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [lastSyncedMillis, setLastSyncedMillis] = useState<number | null>(null);
  const shopMetaDocIdRef = useRef<string>('profile');

  const [shopProfile, setShopProfile] = useState<ShopProfile>(DEFAULT_SHOP_PROFILE);
  const [weatherLocation, setWeatherLocation] = useState<WeatherLocation>(DEFAULT_WEATHER_LOCATION);
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [cloudMeta, setCloudMeta] = useState<CloudBackupMeta>({
    lastBackupMillis: null,
    accountEmail: '',
    deviceLabel: 'This Device',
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

  const showToast = useCallback((message: string, variant: ToastMessage['variant'] = 'success') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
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
      setCloudMeta(data.cloudMeta);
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
      }
    });
    return unsub;
  }, []);

  // Real-time Firestore two-way sync across Android & Web when authenticated
  const uid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;

    setCloudSyncStatus('connecting');
    setCloudSyncError(null);

    const unsubscribe = subscribeUserFirestore(uid, {
      onShopMeta: (profile, metaDocId, syncedTheme, syncedWeather) => {
        if (metaDocId) shopMetaDocIdRef.current = metaDocId;
        if (profile) {
          setShopProfile(profile);
          saveMeta('shopProfile', profile).catch(() => {});
        }
        if (syncedTheme) {
          setThemeState(syncedTheme);
          saveMeta('theme', syncedTheme).catch(() => {});
        }
        if (syncedWeather) {
          setWeatherLocation(syncedWeather);
          saveMeta('weatherLocation', syncedWeather).catch(() => {});
        }
      },
      onCustomers: (items) => {
        setCustomers(items);
        replaceCollectionRecords('customers', items).catch(() => {});
      },
      onProducts: (items) => {
        setProducts(items);
        replaceCollectionRecords('products', items).catch(() => {});
      },
      onCrops: (items) => {
        setCrops(items);
        replaceCollectionRecords('crops', items).catch(() => {});
      },
      onPests: (items) => {
        setPests(items);
        replaceCollectionRecords('pests', items).catch(() => {});
      },
      onCombinations: (items) => {
        setCombinations(items);
        replaceCollectionRecords('combinations', items).catch(() => {});
      },
      onCombinationTables: (items) => {
        setCombinationTables(items);
        replaceCollectionRecords('combinationTables', items).catch(() => {});
      },
      onSpraySchedules: (items) => {
        setSpraySchedules(items);
        replaceCollectionRecords('spraySchedules', items).catch(() => {});
      },
      onStockLogs: (items) => {
        setStockLogs(items);
        replaceCollectionRecords('stockLogs', items).catch(() => {});
      },
      onSyncActivity: () => {
        const now = Date.now();
        setCloudSyncStatus('synced');
        setCloudSyncError(null);
        setLastSyncedMillis(now);
      },
      onSyncError: (errMsg) => {
        setCloudSyncStatus('error');
        setCloudSyncError(errMsg);
      },
    });

    return unsubscribe;
  }, [authReady, uid]);

  useEffect(() => {
    getRedirectResult(auth)
      .then((cred) => {
        if (cred?.user) {
          showToast(
            `Signed in as ${cred.user.email || cred.user.displayName} — syncing with Android`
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
      showToast(`Signed in as ${cred.user.email || cred.user.displayName} — syncing with Android`);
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
      await signOut(auth);
      showToast('Signed out of Cloud Sync (local offline data kept)', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-out failed', 'error');
    }
  }, [showToast]);

  const pushLocalRecordsToCloud = useCallback(async () => {
    if (!uid) {
      showToast('Sign in with Google first to sync with Android', 'info');
      return;
    }
    try {
      await Promise.all([
        syncShopMetaToCloud(uid, shopMetaDocIdRef.current, shopProfile, {
          theme,
          weatherLocation,
        }),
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
      showToast('All local shop records synced to Cloud');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cloud sync failed', 'error');
    }
  }, [
    uid,
    shopProfile,
    theme,
    weatherLocation,
    customers,
    products,
    crops,
    pests,
    combinations,
    combinationTables,
    spraySchedules,
    stockLogs,
    showToast,
  ]);

  const syncSafeWrite = useCallback(
    async (col: SyncCollectionKey, docId: string, record: unknown) => {
      if (!uid) return;
      try {
        await syncUpsertDoc(uid, col, docId, record);
      } catch (err) {
        setCloudSyncError(err instanceof Error ? err.message : 'Cloud write failed');
      }
    },
    [uid]
  );

  const syncSafeDelete = useCallback(
    async (col: SyncCollectionKey, docId: string) => {
      if (!uid) return;
      try {
        await syncDeleteDoc(uid, col, docId);
      } catch (err) {
        setCloudSyncError(err instanceof Error ? err.message : 'Cloud delete failed');
      }
    },
    [uid]
  );

  const setTheme = useCallback(
    async (next: ThemeId) => {
      setThemeState(next);
      await saveMeta('theme', next);
      if (uid) {
        syncShopMetaToCloud(uid, shopMetaDocIdRef.current, shopProfile, { theme: next }).catch(
          () => {}
        );
      }
      showToast(`Theme switched to ${next}`);
    },
    [uid, shopProfile, showToast]
  );

  const updateShopProfile = useCallback(
    async (profile: ShopProfile) => {
      const updated = { ...profile, updatedAtMillis: Date.now() };
      setShopProfile(updated);
      await saveMeta('shopProfile', updated);
      if (uid) {
        try {
          await syncShopMetaToCloud(uid, shopMetaDocIdRef.current, updated);
        } catch (err) {
          setCloudSyncError(err instanceof Error ? err.message : 'Shop profile cloud sync failed');
        }
      }
      showToast('Shop profile saved');
    },
    [uid, showToast]
  );

  const updateWeatherLocation = useCallback(
    async (loc: WeatherLocation) => {
      setWeatherLocation(loc);
      await saveMeta('weatherLocation', loc);
      if (uid) {
        syncShopMetaToCloud(uid, shopMetaDocIdRef.current, shopProfile, {
          weatherLocation: loc,
        }).catch(() => {});
      }
      showToast(`Weather location set to ${loc.name}`);
      await refreshWeather(loc);
    },
    [uid, shopProfile, refreshWeather, showToast]
  );

  const updateCloudMeta = useCallback(async (meta: CloudBackupMeta) => {
    setCloudMeta(meta);
    await saveMeta('cloudMeta', meta);
  }, []);

  const saveCustomer = useCallback(
    async (c: Customer) => {
      await putRecord('customers', c);
      setCustomers((prev) => {
        const exists = prev.some((x) => x.id === c.id);
        const list = exists ? prev.map((x) => (x.id === c.id ? c : x)) : [c, ...prev];
        return list.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
      });
      await syncSafeWrite('customers', c.id, c);
      showToast(`Customer "${c.name}" saved`);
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
      await putRecord('products', p);
      setProducts((prev) => {
        const exists = prev.some((x) => x.id === p.id);
        const list = exists ? prev.map((x) => (x.id === p.id ? p : x)) : [p, ...prev];
        return list.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
      });
      await syncSafeWrite('products', p.id, p);
      if (!silent) showToast(`Product "${p.tradeName}" saved`);
    },
    [syncSafeWrite, showToast]
  );

  const removeProduct = useCallback(
    async (id: string) => {
      await deleteRecord('products', id);
      setProducts((prev) => prev.filter((x) => x.id !== id));
      await syncSafeDelete('products', id);
      showToast('Product deleted', 'info');
    },
    [syncSafeDelete, showToast]
  );

  const adjustProductStock = useCallback(
    async (
      productId: string,
      movementType: StockMovementType,
      quantity: number,
      reason: string
    ): Promise<Product | null> => {
      const target = products.find((p) => p.id === productId);
      if (!target) return null;
      const prevQty = target.stockQuantity;
      let newQty = prevQty;
      let delta = 0;

      if (movementType === 'STOCK_IN') {
        delta = Math.abs(quantity);
        newQty = prevQty + delta;
      } else if (movementType === 'STOCK_OUT') {
        delta = -Math.abs(quantity);
        newQty = Math.max(0, prevQty + delta);
        delta = newQty - prevQty;
      } else {
        newQty = Math.max(0, quantity);
        delta = newQty - prevQty;
      }

      const now = Date.now();
      const updatedProduct: Product = {
        ...target,
        stockQuantity: newQty,
        updatedAtMillis: now,
      };
      const log: StockLog = {
        id: createId('log'),
        productId: target.id,
        productName: target.tradeName,
        movementType,
        quantityDelta: delta,
        previousQuantity: prevQty,
        newQuantity: newQty,
        reason: reason.trim() || movementType.replace('_', ' '),
        performedByEmail:
          firebaseUser?.email || cloudMeta.accountEmail || shopProfile.ownerName || 'Shop Owner',
        createdAtMillis: now,
      };

      await Promise.all([putRecord('products', updatedProduct), putRecord('stockLogs', log)]);
      setProducts((prev) => prev.map((x) => (x.id === productId ? updatedProduct : x)));
      setStockLogs((prev) => [log, ...prev]);

      await Promise.all([
        syncSafeWrite('products', updatedProduct.id, updatedProduct),
        syncSafeWrite('stockLogs', log.id, log),
      ]);
      return updatedProduct;
    },
    [products, firebaseUser?.email, cloudMeta.accountEmail, shopProfile.ownerName, syncSafeWrite]
  );

  const saveCrop = useCallback(
    async (c: Crop) => {
      await putRecord('crops', c);
      setCrops((prev) => {
        const exists = prev.some((x) => x.id === c.id);
        return exists ? prev.map((x) => (x.id === c.id ? c : x)) : [c, ...prev];
      });
      await syncSafeWrite('crops', c.id, c);
      showToast(`Crop "${c.name}" saved`);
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
      await putRecord('pests', p);
      setPests((prev) => {
        const exists = prev.some((x) => x.id === p.id);
        return exists ? prev.map((x) => (x.id === p.id ? p : x)) : [p, ...prev];
      });
      await syncSafeWrite('pests', p.id, p);
      showToast(`"${p.name}" saved to Pest & Disease database`);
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
      await putRecord('combinations', c);
      setCombinations((prev) => {
        const exists = prev.some((x) => x.id === c.id);
        return exists ? prev.map((x) => (x.id === c.id ? c : x)) : [c, ...prev];
      });
      await syncSafeWrite('combinations', c.id, c);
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
      await putRecord('combinationTables', t);
      setCombinationTables((prev) => {
        const exists = prev.some((x) => x.id === t.id);
        return exists ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev];
      });
      await syncSafeWrite('combinationTables', t.id, t);
      showToast(`Combination table for ${t.cropName} — ${t.diseaseName} saved`);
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
      await putRecord('spraySchedules', s);
      setSpraySchedules((prev) => {
        const exists = prev.some((x) => x.id === s.id);
        const list = exists ? prev.map((x) => (x.id === s.id ? s : x)) : [s, ...prev];
        return list.sort((a, b) => a.nextSprayDateMillis - b.nextSprayDateMillis);
      });
      await syncSafeWrite('spraySchedules', s.id, s);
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
        const typed = records as Customer[];
        await putManyRecords('customers', typed);
        setCustomers((prev) => [...typed, ...prev]);
        if (uid) await pushManyDocsToCloud(uid, 'customers', typed);
      } else if (store === 'products') {
        const typed = records as Product[];
        await putManyRecords('products', typed);
        setProducts((prev) => [...typed, ...prev]);
        if (uid) await pushManyDocsToCloud(uid, 'products', typed);
      } else if (store === 'crops') {
        const typed = records as Crop[];
        await putManyRecords('crops', typed);
        setCrops((prev) => [...typed, ...prev]);
        if (uid) await pushManyDocsToCloud(uid, 'crops', typed);
      } else if (store === 'pests') {
        const typed = records as PestDisease[];
        await putManyRecords('pests', typed);
        setPests((prev) => [...typed, ...prev]);
        if (uid) await pushManyDocsToCloud(uid, 'pests', typed);
      } else if (store === 'combinations') {
        const typed = records as ChemicalCombination[];
        await putManyRecords('combinations', typed);
        setCombinations((prev) => [...typed, ...prev]);
        if (uid) await pushManyDocsToCloud(uid, 'combinations', typed);
      }
      showToast(`Imported ${records.length} record${records.length === 1 ? '' : 's'} into ${store}`);
    },
    [uid, showToast]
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
          syncShopMetaToCloud(uid, shopMetaDocIdRef.current, reloaded.shopProfile, {
            theme: reloaded.theme,
            weatherLocation: reloaded.weatherLocation,
          }),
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
    signInWithGoogle,
    signOutGoogle,
    pushLocalRecordsToCloud,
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
