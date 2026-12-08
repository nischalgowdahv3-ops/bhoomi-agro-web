import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_SHOP_PROFILE,
  DEFAULT_THEME,
  DEFAULT_WEATHER_LOCATION,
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
  type ThemeId,
  type WeatherLocation,
} from '../types/models';

interface BhoomiAgroDB extends DBSchema {
  customers: { key: string; value: Customer };
  products: { key: string; value: Product };
  crops: { key: string; value: Crop };
  pests: { key: string; value: PestDisease };
  combinations: { key: string; value: ChemicalCombination };
  stockLogs: { key: string; value: StockLog };
  combinationTables: { key: string; value: CombinationTableRecord };
  spraySchedules: { key: string; value: SprayScheduleRecord };
  meta: { key: string; value: { key: string; value: unknown } };
}

const DB_NAME = 'bhoomi_agro_traders_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<BhoomiAgroDB>> | null = null;

function getDB(): Promise<IDBPDatabase<BhoomiAgroDB>> {
  if (!dbPromise) {
    dbPromise = openDB<BhoomiAgroDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('customers')) db.createObjectStore('customers', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('crops')) db.createObjectStore('crops', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('pests')) db.createObjectStore('pests', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('combinations')) db.createObjectStore('combinations', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('stockLogs')) db.createObjectStore('stockLogs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('combinationTables')) db.createObjectStore('combinationTables', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('spraySchedules')) db.createObjectStore('spraySchedules', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export type CollectionStoreName =
  | 'customers'
  | 'products'
  | 'crops'
  | 'pests'
  | 'combinations'
  | 'stockLogs'
  | 'combinationTables'
  | 'spraySchedules';

export interface LoadedAppState {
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
}

export async function loadAllData(): Promise<LoadedAppState> {
  const db = await getDB();
  const [
    customers,
    products,
    crops,
    pests,
    combinations,
    stockLogs,
    combinationTables,
    spraySchedules,
    profileRow,
    weatherRow,
    themeRow,
    cloudRow,
  ] = await Promise.all([
    db.getAll('customers'),
    db.getAll('products'),
    db.getAll('crops'),
    db.getAll('pests'),
    db.getAll('combinations'),
    db.getAll('stockLogs'),
    db.getAll('combinationTables'),
    db.getAll('spraySchedules'),
    db.get('meta', 'shopProfile'),
    db.get('meta', 'weatherLocation'),
    db.get('meta', 'theme'),
    db.get('meta', 'cloudMeta'),
  ]);

  let shopProfile = profileRow?.value as ShopProfile | undefined;
  if (!shopProfile) {
    shopProfile = { ...DEFAULT_SHOP_PROFILE, createdAtMillis: Date.now(), updatedAtMillis: Date.now() };
    await db.put('meta', { key: 'shopProfile', value: shopProfile });
  }

  let weatherLocation = weatherRow?.value as WeatherLocation | undefined;
  if (!weatherLocation) {
    weatherLocation = { ...DEFAULT_WEATHER_LOCATION };
    await db.put('meta', { key: 'weatherLocation', value: weatherLocation });
  }

  const savedLsTheme = typeof localStorage !== 'undefined' ? (localStorage.getItem('bhoomi_theme') as ThemeId | null) : null;
  let theme = (themeRow?.value as ThemeId | undefined) || savedLsTheme || DEFAULT_THEME;
  if (!themeRow) {
    await db.put('meta', { key: 'theme', value: theme });
  }

  const cloudMeta: CloudBackupMeta = (cloudRow?.value as CloudBackupMeta | undefined) || {
    lastBackupMillis: null,
    accountEmail: '',
    deviceLabel: 'This Device',
  };

  return {
    shopProfile,
    weatherLocation,
    theme,
    cloudMeta,
    customers: customers.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    products: products.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    crops: crops.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    pests: pests.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    combinations: combinations.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    stockLogs: stockLogs.sort((a, b) => b.createdAtMillis - a.createdAtMillis),
    combinationTables: combinationTables.sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    spraySchedules: spraySchedules.sort((a, b) => a.nextSprayDateMillis - b.nextSprayDateMillis),
  };
}

export async function putRecord<K extends CollectionStoreName>(
  store: K,
  record: BhoomiAgroDB[K]['value']
): Promise<void> {
  const db = await getDB();
  await db.put(store, record);
}

export async function putManyRecords<K extends CollectionStoreName>(
  store: K,
  records: BhoomiAgroDB[K]['value'][]
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(store, 'readwrite');
  for (const r of records) {
    await tx.store.put(r);
  }
  await tx.done;
}

export async function replaceCollectionRecords<K extends CollectionStoreName>(
  store: K,
  records: BhoomiAgroDB[K]['value'][]
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(store, 'readwrite');
  await tx.store.clear();
  for (const r of records) {
    await tx.store.put(r);
  }
  await tx.done;
}

export async function deleteRecord(store: CollectionStoreName, id: string): Promise<void> {
  const db = await getDB();
  await db.delete(store, id);
}

export async function saveMeta(key: 'shopProfile' | 'weatherLocation' | 'theme' | 'cloudMeta', value: unknown): Promise<void> {
  const db = await getDB();
  await db.put('meta', { key, value });
  if (key === 'theme' && typeof localStorage !== 'undefined') {
    localStorage.setItem('bhoomi_theme', String(value));
  }
}

export async function restoreFullBackup(backup: FullShopBackup): Promise<void> {
  const db = await getDB();
  const storeNames: CollectionStoreName[] = [
    'customers',
    'products',
    'crops',
    'pests',
    'combinations',
    'stockLogs',
    'combinationTables',
    'spraySchedules',
  ];

  const txStores: (CollectionStoreName | 'meta')[] = [...storeNames, 'meta'];
  const tx = db.transaction(txStores, 'readwrite');
  for (const s of storeNames) {
    await tx.objectStore(s).clear();
  }

  for (const item of backup.customers || []) await tx.objectStore('customers').put(item);
  for (const item of backup.products || []) await tx.objectStore('products').put(item);
  for (const item of backup.crops || []) await tx.objectStore('crops').put(item);
  for (const item of backup.pests || []) await tx.objectStore('pests').put(item);
  for (const item of backup.combinations || []) await tx.objectStore('combinations').put(item);
  for (const item of backup.stockLogs || []) await tx.objectStore('stockLogs').put(item);
  for (const item of backup.combinationTables || []) await tx.objectStore('combinationTables').put(item);
  for (const item of backup.spraySchedules || []) await tx.objectStore('spraySchedules').put(item);

  if (backup.shopProfile) {
    await tx.objectStore('meta').put({ key: 'shopProfile', value: backup.shopProfile });
  }
  if (backup.weatherLocation) {
    await tx.objectStore('meta').put({ key: 'weatherLocation', value: backup.weatherLocation });
  }
  if (backup.theme) {
    await tx.objectStore('meta').put({ key: 'theme', value: backup.theme });
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('bhoomi_theme', backup.theme);
    }
  }
  await tx.done;
}

export async function clearAllShopRecords(): Promise<void> {
  const db = await getDB();
  const storeNames: CollectionStoreName[] = [
    'customers',
    'products',
    'crops',
    'pests',
    'combinations',
    'stockLogs',
    'combinationTables',
    'spraySchedules',
  ];
  const tx = db.transaction(storeNames, 'readwrite');
  for (const s of storeNames) {
    await tx.objectStore(s).clear();
  }
  await tx.done;
}
