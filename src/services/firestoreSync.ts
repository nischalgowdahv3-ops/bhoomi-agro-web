import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CROP_SEASONS,
  DEFAULT_SHOP_PROFILE,
  PEST_RECORD_TYPES,
  PRODUCT_CATEGORIES,
  SEVERITY_LEVELS,
  STOCK_MOVEMENT_TYPES,
  type ChemicalCombination,
  type CombinationTableRecord,
  type Crop,
  type CropSeason,
  type Customer,
  type PestDisease,
  type PestRecordType,
  type Product,
  type ProductCategory,
  type SeverityLevel,
  type ShopProfile,
  type SprayScheduleRecord,
  type StockLog,
  type StockMovementType,
  type ThemeId,
  type WeatherLocation,
  UI_THEMES,
} from '../types/models';

const MAX_SYNC_DOCS = 500;

function toMillis(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string' && !Number.isNaN(Number(val))) return Number(val);
  return fallback;
}

function toStr(val: unknown, fallback = ''): string {
  if (val === undefined || val === null) return fallback;
  return String(val);
}

function toNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeLogoValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Skip Android-local-only file URIs that cannot be loaded from a browser
  if (
    trimmed.startsWith('content://') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('/data/') ||
    trimmed.startsWith('/storage/')
  ) {
    return '';
  }
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  // Treat long base64 strings from Android as embedded image data URLs
  if (trimmed.length > 64 && /^[A-Za-z0-9+/=\r\n]+$/.test(trimmed)) {
    const clean = trimmed.replace(/\s+/g, '');
    const mime = clean.startsWith('iVBOR')
      ? 'image/png'
      : clean.startsWith('UklGR')
      ? 'image/webp'
      : 'image/jpeg';
    return `data:${mime};base64,${clean}`;
  }
  return '';
}

function extractShopLogo(data: DocumentData): string {
  const candidates = [
    data.shopLogo,
    data.logoDataUrl,
    data.logoBase64,
    data.shopLogoBase64,
    data.logoUrl,
    data.shopLogoUrl,
    data.logoImage,
    data.logo,
    data.imageBase64,
  ];
  for (const c of candidates) {
    const normalized = normalizeLogoValue(c);
    if (normalized) return normalized;
  }
  return '';
}

function normalizeCategory(raw: unknown): ProductCategory {
  const s = toStr(raw).toLowerCase();
  for (const cat of PRODUCT_CATEGORIES) {
    if (cat.toLowerCase() === s) return cat;
  }
  for (const cat of PRODUCT_CATEGORIES) {
    if (s && s.includes(cat.toLowerCase().slice(0, 5))) return cat;
  }
  return 'Insecticides';
}

function normalizeSeason(raw: unknown): CropSeason {
  const s = toStr(raw).toLowerCase();
  for (const season of CROP_SEASONS) {
    if (season.toLowerCase() === s) return season;
  }
  return 'Monsoon';
}

function normalizePestType(raw: unknown): PestRecordType {
  const s = toStr(raw).toLowerCase();
  for (const t of PEST_RECORD_TYPES) {
    if (t.toLowerCase() === s) return t;
  }
  return 'Pest';
}

function normalizeSeverity(raw: unknown): SeverityLevel {
  const s = toStr(raw).toLowerCase();
  for (const lvl of SEVERITY_LEVELS) {
    if (lvl.toLowerCase() === s) return lvl;
  }
  return 'Medium';
}

function normalizeMovementType(raw: unknown): StockMovementType {
  const s = toStr(raw).toUpperCase();
  for (const m of STOCK_MOVEMENT_TYPES) {
    if (m === s) return m;
  }
  return 'ADJUSTMENT';
}

function parseStringArray(raw: unknown, fallback: string[] = []): string[] {
  if (Array.isArray(raw)) return raw.map((x) => toStr(x));
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((x) => toStr(x));
    } catch {
      return raw
        .split(/[\n,|]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return fallback;
}

function parseCellsGrid(raw: DocumentData, rowCount: number, colCount: number): string[][] {
  const candidate = raw.cells ?? raw.cellsJson ?? raw.grid ?? raw.gridJson;
  let parsed: unknown = candidate;
  if (typeof candidate === 'string' && candidate.trim()) {
    try {
      parsed = JSON.parse(candidate);
    } catch {
      parsed = null;
    }
  }
  if (Array.isArray(parsed)) {
    return parsed.map((r) => (Array.isArray(r) ? r.map((c) => toStr(c)) : []));
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const keys = Object.keys(obj).sort((a, b) => Number(a) - Number(b));
    if (keys.length > 0) {
      return keys.map((k) => (Array.isArray(obj[k]) ? (obj[k] as unknown[]).map((c) => toStr(c)) : []));
    }
  }
  return Array.from({ length: rowCount }, () => Array.from({ length: colCount }, () => ''));
}

function isSoftDeleted(data: DocumentData): boolean {
  return data.deleted === true || data.isDeleted === true;
}

export function mapCustomerFromDoc(docId: string, d: DocumentData): Customer {
  const now = Date.now();
  return {
    id: docId,
    customerId: toStr(d.customerId || d.code || docId),
    name: toStr(d.name),
    phoneNumber: toStr(d.phoneNumber || d.phone),
    alternatePhone: toStr(d.alternatePhone),
    address: toStr(d.address),
    village: toStr(d.village),
    taluk: toStr(d.taluk),
    district: toStr(d.district),
    pinCode: toStr(d.pinCode || d.pincode),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapProductFromDoc(docId: string, d: DocumentData): Product {
  const now = Date.now();
  return {
    id: docId,
    tradeName: toStr(d.tradeName || d.name),
    company: toStr(d.company),
    category: normalizeCategory(d.category),
    chemicalComposition: toStr(d.chemicalComposition || d.composition),
    dosage: toStr(d.dosage),
    purchasePrice: toNum(d.purchasePrice, 0),
    sellingPrice: toNum(d.sellingPrice, 0),
    stockQuantity: toNum(d.stockQuantity, 0),
    expiryDate: toStr(d.expiryDate),
    barcode: toStr(d.barcode).slice(0, 80),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapCropFromDoc(docId: string, d: DocumentData): Crop {
  const now = Date.now();
  return {
    id: docId,
    name: toStr(d.name),
    scientificName: toStr(d.scientificName),
    season: normalizeSeason(d.season),
    durationDays: toNum(d.durationDays, 0),
    soilType: toStr(d.soilType),
    stageNotes: toStr(d.stageNotes),
    winterDiseases: toStr(d.winterDiseases),
    summerDiseases: toStr(d.summerDiseases),
    monsoonDiseases: toStr(d.monsoonDiseases),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapPestFromDoc(docId: string, d: DocumentData): PestDisease {
  const now = Date.now();
  return {
    id: docId,
    name: toStr(d.name),
    recordType: normalizePestType(d.recordType),
    affectedCrops: toStr(d.affectedCrops),
    symptoms: toStr(d.symptoms),
    recommendedControl: toStr(d.recommendedControl),
    severity: normalizeSeverity(d.severity),
    imagePaths: parseStringArray(d.imagePaths ?? d.imagePathsJson, []),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapCombinationFromDoc(docId: string, d: DocumentData): ChemicalCombination {
  const now = Date.now();
  return {
    id: docId,
    productNames: toStr(d.productNames),
    chemicalComposition: toStr(d.chemicalComposition),
    targetPestOrDisease: toStr(d.targetPestOrDisease),
    dosagePerLitre: toStr(d.dosagePerLitre),
    dosagePerAcre: toStr(d.dosagePerAcre),
    notes: toStr(d.notes),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapCombinationTableFromDoc(docId: string, d: DocumentData): CombinationTableRecord {
  const now = Date.now();
  const rowLabels = parseStringArray(d.rowLabels ?? d.rowLabelsJson, ['Row A', 'Row B', 'Row C', 'Row D']);
  const columnHeaders = parseStringArray(
    d.columnHeaders ?? d.columnHeadersJson,
    Array.from({ length: 15 }, (_, i) => `Col ${i + 1}`)
  );
  const cells = parseCellsGrid(d, rowLabels.length, columnHeaders.length);
  return {
    id: docId,
    cropId: toStr(d.cropId),
    cropName: toStr(d.cropName),
    diseaseName: toStr(d.diseaseName),
    rowLabels,
    columnHeaders,
    cells,
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapSprayScheduleFromDoc(docId: string, d: DocumentData): SprayScheduleRecord {
  const now = Date.now();
  const sprayDateMillis = toMillis(d.sprayDateMillis, now);
  const repeatIntervalDays = toNum(d.repeatIntervalDays, 10);
  const phiDays = toNum(d.phiDays, 7);
  return {
    id: docId,
    farmerName: toStr(d.farmerName),
    farmerPhone: toStr(d.farmerPhone),
    cropName: toStr(d.cropName),
    diseaseOrPest: toStr(d.diseaseOrPest),
    productsUsed: toStr(d.productsUsed),
    areaAcres: toNum(d.areaAcres, 1),
    sprayDateMillis,
    repeatIntervalDays,
    nextSprayDateMillis: toMillis(d.nextSprayDateMillis, sprayDateMillis + repeatIntervalDays * 86400000),
    phiDays,
    safeHarvestDateMillis: toMillis(d.safeHarvestDateMillis, sprayDateMillis + phiDays * 86400000),
    status: toStr(d.status).toUpperCase() === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED',
    notes: toStr(d.notes),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
    updatedAtMillis: toMillis(d.updatedAtMillis ?? d.updatedAt, now),
  };
}

export function mapStockLogFromDoc(docId: string, d: DocumentData): StockLog {
  const now = Date.now();
  return {
    id: docId,
    productId: toStr(d.productId),
    productName: toStr(d.productName),
    movementType: normalizeMovementType(d.movementType),
    quantityDelta: toNum(d.quantityDelta, 0),
    previousQuantity: toNum(d.previousQuantity, 0),
    newQuantity: toNum(d.newQuantity, 0),
    reason: toStr(d.reason),
    performedByEmail: toStr(d.performedByEmail),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
  };
}

export type SyncCollectionKey =
  | 'customers'
  | 'products'
  | 'crops'
  | 'pests'
  | 'combinations'
  | 'combinationTables'
  | 'spraySchedules'
  | 'stockLogs';

export interface LiveSyncCallbacks {
  onShopMeta: (
    profile: ShopProfile | null,
    metaDocId: string | null,
    theme?: ThemeId,
    weatherLocation?: WeatherLocation
  ) => void;
  onCustomers: (items: Customer[]) => void;
  onProducts: (items: Product[]) => void;
  onCrops: (items: Crop[]) => void;
  onPests: (items: PestDisease[]) => void;
  onCombinations: (items: ChemicalCombination[]) => void;
  onCombinationTables: (items: CombinationTableRecord[]) => void;
  onSpraySchedules: (items: SprayScheduleRecord[]) => void;
  onStockLogs: (items: StockLog[]) => void;
  onSyncActivity: () => void;
  onSyncError: (errMsg: string) => void;
}

export function subscribeUserFirestore(uid: string, cb: LiveSyncCallbacks): () => void {
  const unsubscribers: (() => void)[] = [];

  const handleErr = (path: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    cb.onSyncError(msg);
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch {
      // already logged structured FirestoreErrorInfo
    }
  };

  // 1. shopMeta
  const shopMetaPath = `users/${uid}/shopMeta`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, shopMetaPath), limit(20)),
      (snap) => {
        let profile: ShopProfile | null = null;
        let metaDocId: string | null = null;
        let syncedTheme: ThemeId | undefined;
        let syncedWeather: WeatherLocation | undefined;
        let syncedLogo = '';

        for (const d of snap.docs) {
          const data = d.data();
          const docLogo = extractShopLogo(data);
          if (docLogo) {
            syncedLogo = docLogo;
          }
          if (data.shopName !== undefined || data.ownerName !== undefined || d.id === 'profile' || d.id === 'shopProfile') {
            metaDocId = d.id;
            const now = Date.now();
            profile = {
              id: d.id,
              ownerName: toStr(data.ownerName, DEFAULT_SHOP_PROFILE.ownerName),
              shopName: toStr(data.shopName, DEFAULT_SHOP_PROFILE.shopName),
              shopPhone: toStr(data.shopPhone),
              shopAddress: toStr(data.shopAddress),
              licenseInfo: toStr(data.licenseInfo),
              shopLogo: docLogo || syncedLogo || undefined,
              lowStockThreshold: toNum(data.lowStockThreshold, DEFAULT_SHOP_PROFILE.lowStockThreshold),
              expiryWarningDays: toNum(data.expiryWarningDays, DEFAULT_SHOP_PROFILE.expiryWarningDays),
              createdAtMillis: toMillis(data.createdAtMillis, now),
              updatedAtMillis: toMillis(data.updatedAtMillis, now),
            };
          }
          if (typeof data.theme === 'string' && data.theme in UI_THEMES) {
            syncedTheme = data.theme as ThemeId;
          }
          if (data.weatherLocation && typeof data.weatherLocation === 'object') {
            const wl = data.weatherLocation as Record<string, unknown>;
            if (typeof wl.name === 'string' && typeof wl.latitude === 'number' && typeof wl.longitude === 'number') {
              syncedWeather = {
                name: wl.name,
                region: toStr(wl.region, 'Karnataka, India'),
                latitude: wl.latitude,
                longitude: wl.longitude,
              };
            }
          }
        }
        if (profile && syncedLogo && !profile.shopLogo) {
          profile.shopLogo = syncedLogo;
        }
        cb.onShopMeta(profile, metaDocId, syncedTheme, syncedWeather);
        cb.onSyncActivity();
      },
      (err) => handleErr(shopMetaPath, err)
    )
  );

  // 2. customers
  const customersPath = `users/${uid}/customers`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, customersPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapCustomerFromDoc(d.id, d.data()))
          .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
        cb.onCustomers(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(customersPath, err)
    )
  );

  // 3. products
  const productsPath = `users/${uid}/products`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, productsPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapProductFromDoc(d.id, d.data()))
          .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
        cb.onProducts(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(productsPath, err)
    )
  );

  // 4. crops
  const cropsPath = `users/${uid}/crops`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, cropsPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapCropFromDoc(d.id, d.data()))
          .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
        cb.onCrops(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(cropsPath, err)
    )
  );

  // 5. pests
  const pestsPath = `users/${uid}/pests`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, pestsPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapPestFromDoc(d.id, d.data()))
          .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
        cb.onPests(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(pestsPath, err)
    )
  );

  // 6. combinations
  const combinationsPath = `users/${uid}/combinations`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, combinationsPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapCombinationFromDoc(d.id, d.data()))
          .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
        cb.onCombinations(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(combinationsPath, err)
    )
  );

  // 7. combinationTables
  const tablesPath = `users/${uid}/combinationTables`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, tablesPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapCombinationTableFromDoc(d.id, d.data()))
          .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis);
        cb.onCombinationTables(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(tablesPath, err)
    )
  );

  // 8. spraySchedules
  const schedulesPath = `users/${uid}/spraySchedules`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, schedulesPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapSprayScheduleFromDoc(d.id, d.data()))
          .sort((a, b) => a.nextSprayDateMillis - b.nextSprayDateMillis);
        cb.onSpraySchedules(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(schedulesPath, err)
    )
  );

  // 9. stockLogs
  const logsPath = `users/${uid}/stockLogs`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, logsPath), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items = snap.docs
          .filter((d) => !isSoftDeleted(d.data()))
          .map((d) => mapStockLogFromDoc(d.id, d.data()))
          .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
        cb.onStockLogs(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(logsPath, err)
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

function serializeForFirestore(col: SyncCollectionKey, record: unknown): Record<string, unknown> {
  if (col === 'combinationTables') {
    const t = record as CombinationTableRecord;
    return {
      id: t.id,
      cropId: t.cropId,
      cropName: t.cropName,
      diseaseName: t.diseaseName,
      rowLabels: t.rowLabels,
      columnHeaders: t.columnHeaders,
      // Firestore does not allow nested arrays (string[][]), so store JSON string cleanly
      cellsJson: JSON.stringify(t.cells),
      updatedAtMillis: t.updatedAtMillis,
    };
  }
  if (col === 'pests') {
    const p = record as PestDisease;
    // Keep image paths bounded to stay well below Firestore's 1MB doc limit
    const safeImages = (p.imagePaths || [])
      .filter((img) => img.length <= 120000)
      .slice(0, 6);
    return {
      ...p,
      imagePaths: safeImages,
    };
  }
  return { ...(record as Record<string, unknown>) };
}

export async function syncUpsertDoc(
  uid: string,
  col: SyncCollectionKey,
  docId: string,
  record: unknown
): Promise<void> {
  const path = `users/${uid}/${col}/${docId}`;
  try {
    const payload = serializeForFirestore(col, record);
    await setDoc(doc(db, `users/${uid}/${col}`, docId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncDeleteDoc(
  uid: string,
  col: SyncCollectionKey,
  docId: string
): Promise<void> {
  const path = `users/${uid}/${col}/${docId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/${col}`, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncShopMetaToCloud(
  uid: string,
  metaDocId: string,
  profile: ShopProfile,
  extra?: { theme?: ThemeId; weatherLocation?: WeatherLocation }
): Promise<void> {
  const targetDocId = metaDocId || 'profile';
  const path = `users/${uid}/shopMeta/${targetDocId}`;
  try {
    const payload: Record<string, unknown> = {
      id: targetDocId,
      ownerName: profile.ownerName,
      shopName: profile.shopName,
      shopPhone: profile.shopPhone,
      shopAddress: profile.shopAddress,
      licenseInfo: profile.licenseInfo,
      lowStockThreshold: profile.lowStockThreshold,
      expiryWarningDays: profile.expiryWarningDays,
      createdAtMillis: profile.createdAtMillis,
      updatedAtMillis: profile.updatedAtMillis,
    };
    if (profile.shopLogo !== undefined) {
      payload.shopLogo = profile.shopLogo;
      payload.logoBase64 = profile.shopLogo;
    }
    if (extra?.theme) payload.theme = extra.theme;
    if (extra?.weatherLocation) payload.weatherLocation = extra.weatherLocation;
    await setDoc(doc(db, `users/${uid}/shopMeta`, targetDocId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushManyDocsToCloud(
  uid: string,
  col: SyncCollectionKey,
  records: { id: string }[]
): Promise<void> {
  if (!records.length) return;
  const path = `users/${uid}/${col}`;
  try {
    // Chunk into Firestore batches of <= 400 writes
    for (let i = 0; i < records.length; i += 400) {
      const chunk = records.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const rec of chunk) {
        const ref = doc(db, path, rec.id);
        batch.set(ref, serializeForFirestore(col, rec), { merge: true });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
