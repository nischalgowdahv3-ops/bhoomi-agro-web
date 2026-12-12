import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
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
  createId,
  type ChemicalCombination,
  type CombinationTableRecord,
  type CounterDevice,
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
} from '../types/models';

const MAX_SYNC_DOCS = 500;

/**
 * Sanitizes ANY document ID to strictly satisfy ^[a-zA-Z0-9_-]{1,128}$
 * (required by live zero-trust Android Firestore security rules).
 */
export function sanitizeFirestoreDocId(raw: string, fallbackPrefix = 'doc'): string {
  const trimmed = String(raw || '').trim();
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(trimmed)) {
    return trimmed;
  }
  const base =
    trimmed
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || fallbackPrefix;
  let h = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    h ^= trimmed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const shortHash = (h >>> 0).toString(36);
  const maxBaseLen = Math.max(1, 128 - shortHash.length - 1);
  return `${base.slice(0, maxBaseLen)}_${shortHash}`.slice(0, 128);
}

function toMillis(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: unknown }).toMillis === 'function'
  ) {
    return Math.round((val as { toMillis: () => number }).toMillis());
  }
  if (typeof val === 'string' && val.trim() && !Number.isNaN(Number(val))) {
    return Math.round(Number(val));
  }
  return Math.round(fallback);
}

function toStr(val: unknown, fallback = ''): string {
  if (val === undefined || val === null) return fallback;
  return String(val);
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = toStr(val, fallback).trim();
  return (s || fallback).slice(0, maxLen);
}

function clampOptionalStr(val: unknown, maxLen: number): string {
  return toStr(val, '').trim().slice(0, maxLen);
}

function toNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(toNum(val, fallback));
  return Math.max(min, Math.min(max, n));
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
  // Prefer Android / zero-trust cellsFlat format
  if (Array.isArray(raw.cellsFlat)) {
    const flat = raw.cellsFlat.map((c: unknown) => toStr(c));
    const safeRows = Math.max(1, rowCount);
    const safeCols = Math.max(1, colCount);
    const grid: string[][] = [];
    for (let r = 0; r < safeRows; r++) {
      const row: string[] = [];
      for (let c = 0; c < safeCols; c++) {
        row.push(flat[r * safeCols + c] ?? '');
      }
      grid.push(row);
    }
    return grid;
  }

  // Fallback compatibility for legacy cells / cellsJson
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
      return keys.map((k) =>
        Array.isArray(obj[k]) ? (obj[k] as unknown[]).map((c) => toStr(c)) : []
      );
    }
  }
  return Array.from({ length: rowCount }, () => Array.from({ length: colCount }, () => ''));
}

function flattenCellsGrid(cells: string[][], rowCount: number, colCount: number): string[] {
  const flat: string[] = [];
  for (let r = 0; r < rowCount; r++) {
    const row = Array.isArray(cells[r]) ? cells[r] : [];
    for (let c = 0; c < colCount; c++) {
      if (flat.length >= 3000) return flat;
      flat.push(toStr(row[c], '').slice(0, 200));
    }
  }
  return flat;
}

function isSoftDeleted(data: DocumentData): boolean {
  return data.deleted === true || data.isDeleted === true;
}

// ====================================================================
// DOCUMENT MAPPERS (Firestore -> App Models)
// ====================================================================

export function mapShopProfileFromDoc(docId: string, data: DocumentData): ShopProfile {
  const now = Date.now();
  return {
    id: docId,
    ownerName: toStr(data.ownerName, DEFAULT_SHOP_PROFILE.ownerName),
    shopName: toStr(data.shopName, DEFAULT_SHOP_PROFILE.shopName),
    shopPhone: toStr(data.shopPhone),
    shopAddress: toStr(data.shopAddress),
    licenseInfo: toStr(data.licenseInfo),
    lowStockThreshold: toInt(data.lowStockThreshold, 0, 100000, DEFAULT_SHOP_PROFILE.lowStockThreshold),
    expiryWarningDays: toInt(data.expiryWarningDays, 1, 3650, DEFAULT_SHOP_PROFILE.expiryWarningDays),
    createdAtMillis: toMillis(data.createdAt ?? data.createdAtMillis, now),
    updatedAtMillis: toMillis(data.updatedAtMillis ?? data.updatedAt, now),
  };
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
    createdAtMillis: toMillis(d.createdAt ?? d.createdAtMillis, now),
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
    purchasePrice: Math.max(0, toNum(d.purchasePrice, 0)),
    sellingPrice: Math.max(0, toNum(d.sellingPrice, 0)),
    stockQuantity: toInt(d.stockQuantity, 0, 10_000_000, 0),
    expiryDate: toStr(d.expiryDate),
    barcode: toStr(d.barcode).slice(0, 80),
    createdAtMillis: toMillis(d.createdAt ?? d.createdAtMillis, now),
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
    createdAtMillis: toMillis(d.createdAt ?? d.createdAtMillis, now),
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
    createdAtMillis: toMillis(d.createdAt ?? d.createdAtMillis, now),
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
    createdAtMillis: toMillis(d.createdAt ?? d.createdAtMillis, now),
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
  const repeatIntervalDays = toInt(d.repeatIntervalDays, 0, 365, 10);
  const phiDays = toInt(d.phiDays, 0, 365, 7);
  return {
    id: docId,
    farmerName: toStr(d.farmerName),
    farmerPhone: toStr(d.farmerPhone),
    cropName: toStr(d.cropName),
    diseaseOrPest: toStr(d.diseaseOrPest),
    productsUsed: toStr(d.productsUsed),
    areaAcres: Math.max(0, toNum(d.areaAcres, 1)),
    sprayDateMillis,
    repeatIntervalDays,
    nextSprayDateMillis: toMillis(
      d.nextSprayDateMillis,
      sprayDateMillis + repeatIntervalDays * 86400000
    ),
    phiDays,
    safeHarvestDateMillis: toMillis(
      d.safeHarvestDateMillis,
      sprayDateMillis + phiDays * 86400000
    ),
    status: toStr(d.status).toUpperCase() === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED',
    notes: toStr(d.notes),
    createdAtMillis: toMillis(d.createdAt ?? d.createdAtMillis, now),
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
    quantityDelta: toInt(d.quantityDelta, -10_000_000, 10_000_000, 0),
    previousQuantity: toInt(d.previousQuantity, 0, 10_000_000, 0),
    newQuantity: toInt(d.newQuantity, 0, 10_000_000, 0),
    reason: toStr(d.reason),
    performedByEmail: toStr(d.performedByEmail),
    createdAtMillis: toMillis(d.createdAtMillis ?? d.createdAt, now),
  };
}

export function mapCounterFromDoc(docId: string, d: DocumentData): CounterDevice {
  const now = Date.now();
  return {
    id: docId,
    counterName: toStr(d.counterName, 'Counter'),
    deviceModel: toStr(d.deviceModel, 'Device'),
    platform: toStr(d.platform, 'web'),
    status: toStr(d.status).toUpperCase() === 'OFFLINE' ? 'OFFLINE' : 'ONLINE',
    lastActiveMillis: toMillis(d.lastActiveMillis ?? d.updatedAt, now),
  };
}

// ====================================================================
// STRICT ALLOWLIST SERIALIZERS (NEVER include "id", NEVER extra keys!)
// ====================================================================

export type SyncCollectionKey =
  | 'customers'
  | 'products'
  | 'crops'
  | 'pests'
  | 'combinations'
  | 'combinationTables'
  | 'spraySchedules'
  | 'stockLogs';

function buildShopMetaMutable(profile: ShopProfile, lastSyncedDevice: string): Record<string, unknown> {
  return {
    shopName: clampStr(profile.shopName, 120, 'Bhoomi Agro Traders'),
    ownerName: clampOptionalStr(profile.ownerName, 120),
    shopPhone: clampOptionalStr(profile.shopPhone, 40),
    shopAddress: clampOptionalStr(profile.shopAddress, 300),
    licenseInfo: clampOptionalStr(profile.licenseInfo, 160),
    lowStockThreshold: toInt(profile.lowStockThreshold, 0, 100000, 10),
    expiryWarningDays: toInt(profile.expiryWarningDays, 1, 3650, 30),
    lastSyncedDevice: clampOptionalStr(lastSyncedDevice, 100),
    updatedAtMillis: toMillis(profile.updatedAtMillis, Date.now()),
  };
}

function buildCustomerMutable(c: Customer): Record<string, unknown> {
  return {
    customerId: clampOptionalStr(c.customerId, 80),
    name: clampStr(c.name, 120, 'Customer'),
    phoneNumber: clampOptionalStr(c.phoneNumber, 40),
    alternatePhone: clampOptionalStr(c.alternatePhone, 40),
    address: clampOptionalStr(c.address, 300),
    village: clampOptionalStr(c.village, 120),
    taluk: clampOptionalStr(c.taluk, 120),
    district: clampOptionalStr(c.district, 120),
    pinCode: clampOptionalStr(c.pinCode, 20),
    updatedAtMillis: toMillis(c.updatedAtMillis, Date.now()),
  };
}

function buildProductMutable(p: Product): Record<string, unknown> {
  return {
    tradeName: clampStr(p.tradeName, 140, 'Agro Product'),
    company: clampOptionalStr(p.company, 120),
    category: normalizeCategory(p.category),
    chemicalComposition: clampOptionalStr(p.chemicalComposition, 300),
    dosage: clampOptionalStr(p.dosage, 120),
    purchasePrice: Math.max(0, toNum(p.purchasePrice, 0)),
    sellingPrice: Math.max(0, toNum(p.sellingPrice, 0)),
    stockQuantity: toInt(p.stockQuantity, 0, 10_000_000, 0),
    expiryDate: clampOptionalStr(p.expiryDate, 40),
    barcode: clampOptionalStr(p.barcode, 80),
    updatedAtMillis: toMillis(p.updatedAtMillis, Date.now()),
  };
}

function buildCropMutable(c: Crop): Record<string, unknown> {
  return {
    name: clampStr(c.name, 120, 'Crop'),
    season: normalizeSeason(c.season),
    winterDiseases: clampOptionalStr(c.winterDiseases, 500),
    summerDiseases: clampOptionalStr(c.summerDiseases, 500),
    monsoonDiseases: clampOptionalStr(c.monsoonDiseases, 500),
    updatedAtMillis: toMillis(c.updatedAtMillis, Date.now()),
  };
}

function buildPestMutable(p: PestDisease): Record<string, unknown> {
  const safeImages = (p.imagePaths || [])
    .filter((img) => typeof img === 'string' && img.length <= 120000)
    .slice(0, 6);
  return {
    name: clampStr(p.name, 140, 'Pest / Disease'),
    recordType: normalizePestType(p.recordType),
    affectedCrops: clampOptionalStr(p.affectedCrops, 400),
    symptoms: clampOptionalStr(p.symptoms, 1000),
    recommendedControl: clampOptionalStr(p.recommendedControl, 1000),
    severity: normalizeSeverity(p.severity),
    imagePaths: safeImages,
    updatedAtMillis: toMillis(p.updatedAtMillis, Date.now()),
  };
}

function buildCombinationMutable(c: ChemicalCombination): Record<string, unknown> {
  return {
    productNames: clampStr(c.productNames, 600, 'Chemical Mix'),
    chemicalComposition: clampOptionalStr(c.chemicalComposition, 600),
    targetPestOrDisease: clampOptionalStr(c.targetPestOrDisease, 300),
    dosagePerLitre: clampOptionalStr(c.dosagePerLitre, 120),
    dosagePerAcre: clampOptionalStr(c.dosagePerAcre, 120),
    notes: clampOptionalStr(c.notes, 1000),
    updatedAtMillis: toMillis(c.updatedAtMillis, Date.now()),
  };
}

function buildCombinationTableMutable(t: CombinationTableRecord): Record<string, unknown> {
  const rowLabels = (t.rowLabels || ['Row A']).slice(0, 50).map((s) => toStr(s).slice(0, 80));
  const columnHeaders = (t.columnHeaders || ['Col 1']).slice(0, 60).map((s) => toStr(s).slice(0, 80));
  const cellsFlat = flattenCellsGrid(t.cells || [], rowLabels.length, columnHeaders.length);
  return {
    cropId: clampOptionalStr(t.cropId, 128),
    cropName: clampStr(t.cropName, 120, 'Crop'),
    diseaseName: clampStr(t.diseaseName, 140, 'Disease'),
    rowLabels,
    columnHeaders,
    cellsFlat,
    updatedAtMillis: toMillis(t.updatedAtMillis, Date.now()),
  };
}

function buildSprayScheduleMutable(s: SprayScheduleRecord): Record<string, unknown> {
  const sprayDateMillis = toMillis(s.sprayDateMillis, Date.now());
  const repeatIntervalDays = toInt(s.repeatIntervalDays, 0, 365, 10);
  const phiDays = toInt(s.phiDays, 0, 365, 7);
  return {
    farmerName: clampStr(s.farmerName, 120, 'Farmer'),
    farmerPhone: clampOptionalStr(s.farmerPhone, 40),
    cropName: clampStr(s.cropName, 120, 'Crop'),
    diseaseOrPest: clampOptionalStr(s.diseaseOrPest, 160),
    productsUsed: clampStr(s.productsUsed, 400, 'Spray Product'),
    areaAcres: Math.max(0, toNum(s.areaAcres, 1)),
    sprayDateMillis,
    repeatIntervalDays,
    nextSprayDateMillis: toMillis(
      s.nextSprayDateMillis,
      sprayDateMillis + repeatIntervalDays * 86400000
    ),
    phiDays,
    safeHarvestDateMillis: toMillis(
      s.safeHarvestDateMillis,
      sprayDateMillis + phiDays * 86400000
    ),
    status: s.status === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED',
    notes: clampOptionalStr(s.notes, 500),
    updatedAtMillis: toMillis(s.updatedAtMillis, Date.now()),
  };
}

function buildStockLogCreate(uid: string, l: StockLog): Record<string, unknown> {
  return {
    userId: uid,
    productId: sanitizeFirestoreDocId(l.productId || 'prod', 'prod'),
    productName: clampStr(l.productName, 140, 'Product'),
    movementType: normalizeMovementType(l.movementType),
    quantityDelta: toInt(l.quantityDelta, -10_000_000, 10_000_000, 0),
    previousQuantity: toInt(l.previousQuantity, 0, 10_000_000, 0),
    newQuantity: toInt(l.newQuantity, 0, 10_000_000, 0),
    reason: clampOptionalStr(l.reason, 240),
    performedByEmail: clampOptionalStr(l.performedByEmail, 120),
    createdAtMillis: toMillis(l.createdAtMillis, Date.now()),
    createdAt: serverTimestamp(),
  };
}

function buildCounterMutable(
  counterName: string,
  deviceModel: string,
  platform: 'ios-pwa' | 'web',
  status: 'ONLINE' | 'OFFLINE',
  lastActiveMillis: number
): Record<string, unknown> {
  return {
    counterName: clampStr(counterName, 80, 'Web Counter'),
    deviceModel: clampOptionalStr(deviceModel, 100),
    platform,
    status,
    lastActiveMillis: Math.round(lastActiveMillis),
  };
}

function buildMutableForCollection(
  col: Exclude<SyncCollectionKey, 'stockLogs'>,
  record: unknown
): Record<string, unknown> {
  switch (col) {
    case 'customers':
      return buildCustomerMutable(record as Customer);
    case 'products':
      return buildProductMutable(record as Product);
    case 'crops':
      return buildCropMutable(record as Crop);
    case 'pests':
      return buildPestMutable(record as PestDisease);
    case 'combinations':
      return buildCombinationMutable(record as ChemicalCombination);
    case 'combinationTables':
      return buildCombinationTableMutable(record as CombinationTableRecord);
    case 'spraySchedules':
      return buildSprayScheduleMutable(record as SprayScheduleRecord);
  }
}

// ====================================================================
// STRICT CHECK-BEFORE-WRITE HELPERS (Create vs Update / Append-Only)
// ====================================================================

async function upsertStrictDoc(
  collectionPath: string,
  rawDocId: string,
  uid: string,
  mutableFields: Record<string, unknown>
): Promise<string> {
  const safeId = sanitizeFirestoreDocId(rawDocId);
  const ref = doc(db, collectionPath, safeId);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    // UPDATE: NEVER include createdAt or userId (immutable in live rules)
    await updateDoc(ref, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } else {
    // CREATE: MUST include userId, createdAt, updatedAt
    await setDoc(ref, {
      ...mutableFields,
      userId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  return safeId;
}

export async function createStockLogIfMissing(uid: string, log: StockLog): Promise<void> {
  const safeId = sanitizeFirestoreDocId(log.id, 'log');
  const colPath = `users/${uid}/stockLogs`;
  const path = `${colPath}/${safeId}`;
  try {
    const ref = doc(db, colPath, safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, buildStockLogCreate(uid, log));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncUpsertDoc(
  uid: string,
  col: SyncCollectionKey,
  rawDocId: string,
  record: unknown
): Promise<void> {
  if (col === 'stockLogs') {
    await createStockLogIfMissing(uid, record as StockLog);
    return;
  }
  const safeId = sanitizeFirestoreDocId(rawDocId);
  const colPath = `users/${uid}/${col}`;
  const path = `${colPath}/${safeId}`;
  try {
    const mutableFields = buildMutableForCollection(col, record);
    await upsertStrictDoc(colPath, safeId, uid, mutableFields);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncDeleteDoc(
  uid: string,
  col: SyncCollectionKey,
  rawDocId: string
): Promise<void> {
  if (col === 'stockLogs') return; // stockLogs are immutable / append-only
  const safeId = sanitizeFirestoreDocId(rawDocId);
  const path = `users/${uid}/${col}/${safeId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/${col}`, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncShopMetaToCloud(
  uid: string,
  profile: ShopProfile,
  lastSyncedDevice = 'Web / iOS PWA'
): Promise<void> {
  const colPath = `users/${uid}/shopMeta`;
  const path = `${colPath}/profile`;
  try {
    const mutable = buildShopMetaMutable(profile, lastSyncedDevice);
    await upsertStrictDoc(colPath, 'profile', uid, mutable);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertCounterPresence(
  uid: string,
  counterId: string,
  counterName: string,
  deviceModel: string,
  platform: 'ios-pwa' | 'web',
  status: 'ONLINE' | 'OFFLINE'
): Promise<void> {
  const safeId = sanitizeFirestoreDocId(counterId, 'counter');
  const colPath = `users/${uid}/counters`;
  const path = `${colPath}/${safeId}`;
  try {
    const mutable = buildCounterMutable(counterName, deviceModel, platform, status, Date.now());
    await upsertStrictDoc(colPath, safeId, uid, mutable);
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
  const colPath = `users/${uid}/${col}`;
  try {
    // Fetch existing doc IDs once so we never overwrite createdAt/userId or update append-only stockLogs
    const existingSnap = await getDocs(query(collection(db, colPath), limit(1000)));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    for (const rec of records) {
      const safeId = sanitizeFirestoreDocId(rec.id);
      const ref = doc(db, colPath, safeId);
      if (col === 'stockLogs') {
        if (!existingIds.has(safeId)) {
          await setDoc(ref, buildStockLogCreate(uid, rec as unknown as StockLog));
          existingIds.add(safeId);
        }
        continue;
      }
      const mutable = buildMutableForCollection(col, rec);
      if (existingIds.has(safeId)) {
        await updateDoc(ref, {
          ...mutable,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...mutable,
          userId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingIds.add(safeId);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

// ====================================================================
// ATOMIC TRANSACTIONS (Multi-Counter Oversell Prevention)
// ====================================================================

export interface AtomicStockAdjustmentResult {
  updatedProduct: Product;
  stockLog: StockLog;
}

export async function atomicAdjustStockInCloud(
  uid: string,
  localProduct: Product,
  movementType: StockMovementType,
  quantity: number,
  reason: string,
  performedByEmail: string,
  counterName: string
): Promise<AtomicStockAdjustmentResult> {
  const safeProdId = sanitizeFirestoreDocId(localProduct.id, 'prod');
  const prodRef = doc(db, `users/${uid}/products`, safeProdId);
  const logId = sanitizeFirestoreDocId(createId('log'), 'log');
  const logRef = doc(db, `users/${uid}/stockLogs`, logId);
  const now = Date.now();
  const formattedReason = counterName
    ? `[${counterName}] ${reason.trim() || movementType.replace('_', ' ')}`
    : reason.trim() || movementType.replace('_', ' ');

  try {
    const result = await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(prodRef);
      const liveProd = prodSnap.exists()
        ? mapProductFromDoc(safeProdId, prodSnap.data())
        : { ...localProduct, id: safeProdId };

      const prevQty = toInt(liveProd.stockQuantity, 0, 10_000_000, 0);
      let newQty = prevQty;
      let delta = 0;

      if (movementType === 'STOCK_IN') {
        delta = Math.max(0, Math.round(Math.abs(quantity)));
        newQty = prevQty + delta;
      } else if (movementType === 'STOCK_OUT') {
        const reqOut = Math.max(0, Math.round(Math.abs(quantity)));
        if (prevQty < reqOut) {
          throw new Error(
            `Insufficient live stock for "${liveProd.tradeName}": only ${prevQty} left (another counter may have just sold it).`
          );
        }
        delta = -reqOut;
        newQty = prevQty - reqOut;
      } else {
        newQty = Math.max(0, Math.round(quantity));
        delta = newQty - prevQty;
      }

      const updatedProduct: Product = {
        ...liveProd,
        stockQuantity: newQty,
        updatedAtMillis: now,
      };

      const stockLog: StockLog = {
        id: logId,
        productId: safeProdId,
        productName: liveProd.tradeName,
        movementType,
        quantityDelta: delta,
        previousQuantity: prevQty,
        newQuantity: newQty,
        reason: formattedReason.slice(0, 240),
        performedByEmail: clampOptionalStr(performedByEmail, 120),
        createdAtMillis: now,
      };

      if (prodSnap.exists()) {
        tx.update(prodRef, {
          stockQuantity: newQty,
          updatedAtMillis: now,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(prodRef, {
          ...buildProductMutable(updatedProduct),
          userId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(logRef, buildStockLogCreate(uid, stockLog));
      return { updatedProduct, stockLog };
    });

    return result;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient live stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products/${safeProdId}`);
  }
}

export interface SaleCheckoutItemInput {
  product: Product;
  quantity: number;
}

export async function atomicCheckoutSaleInCloud(
  uid: string,
  items: SaleCheckoutItemInput[],
  customerName: string,
  performedByEmail: string,
  counterName: string
): Promise<{ updatedProducts: Product[]; stockLogs: StockLog[] }> {
  const now = Date.now();
  const baseReason = counterName
    ? `[${counterName}] Sale (${customerName})`
    : `Customer Sale (${customerName})`;

  try {
    return await runTransaction(db, async (tx) => {
      // 1) Read ALL product docs first (required by Firestore transactions)
      const refsAndSnaps = await Promise.all(
        items.map(async (item) => {
          const safeId = sanitizeFirestoreDocId(item.product.id, 'prod');
          const ref = doc(db, `users/${uid}/products`, safeId);
          const snap = await tx.get(ref);
          return { item, safeId, ref, snap };
        })
      );

      // 2) Validate stock availability across all items before writing anything
      const prepared: {
        ref: ReturnType<typeof doc>;
        exists: boolean;
        updatedProduct: Product;
        logRef: ReturnType<typeof doc>;
        stockLog: StockLog;
      }[] = [];

      for (const entry of refsAndSnaps) {
        const reqQty = Math.max(1, Math.round(entry.item.quantity));
        const liveProd = entry.snap.exists()
          ? mapProductFromDoc(entry.safeId, entry.snap.data())
          : { ...entry.item.product, id: entry.safeId };
        const prevQty = toInt(liveProd.stockQuantity, 0, 10_000_000, 0);

        if (prevQty < reqQty) {
          throw new Error(
            `Oversell prevented: "${liveProd.tradeName}" only has ${prevQty} in live stock (requested ${reqQty}). Another counter may have just updated it.`
          );
        }

        const newQty = prevQty - reqQty;
        const updatedProduct: Product = {
          ...liveProd,
          stockQuantity: newQty,
          updatedAtMillis: now,
        };
        const logId = sanitizeFirestoreDocId(createId('log'), 'log');
        const stockLog: StockLog = {
          id: logId,
          productId: entry.safeId,
          productName: liveProd.tradeName,
          movementType: 'STOCK_OUT',
          quantityDelta: -reqQty,
          previousQuantity: prevQty,
          newQuantity: newQty,
          reason: baseReason.slice(0, 240),
          performedByEmail: clampOptionalStr(performedByEmail, 120),
          createdAtMillis: now,
        };

        prepared.push({
          ref: entry.ref,
          exists: entry.snap.exists(),
          updatedProduct,
          logRef: doc(db, `users/${uid}/stockLogs`, logId),
          stockLog,
        });
      }

      // 3) Commit all stock deductions + immutable audit logs atomically
      for (const p of prepared) {
        if (p.exists) {
          tx.update(p.ref, {
            stockQuantity: p.updatedProduct.stockQuantity,
            updatedAtMillis: now,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(p.ref, {
            ...buildProductMutable(p.updatedProduct),
            userId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        tx.set(p.logRef, buildStockLogCreate(uid, p.stockLog));
      }

      return {
        updatedProducts: prepared.map((p) => p.updatedProduct),
        stockLogs: prepared.map((p) => p.stockLog),
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Oversell prevented')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products`);
  }
}

// ====================================================================
// REAL-TIME MULTI-COUNTER LISTENERS (products, stockLogs, counters)
// ====================================================================

export interface LiveMultiCounterCallbacks {
  onProducts: (items: Product[]) => void;
  onStockLogs: (items: StockLog[]) => void;
  onCounters: (items: CounterDevice[]) => void;
  onSyncActivity: () => void;
  onSyncError: (errMsg: string) => void;
}

export function subscribeRealtimeStockAndCounters(
  uid: string,
  cb: LiveMultiCounterCallbacks
): () => void {
  const unsubscribers: (() => void)[] = [];

  const handleErr = (path: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    cb.onSyncError(msg);
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch {
      // structured FirestoreErrorInfo logged
    }
  };

  // 1. Real-time products listener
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

  // 2. Real-time stockLogs listener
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

  // 3. Real-time counters listener
  const countersPath = `users/${uid}/counters`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, countersPath), limit(50)),
      (snap) => {
        const items = snap.docs
          .map((d) => mapCounterFromDoc(d.id, d.data()))
          .sort((a, b) => b.lastActiveMillis - a.lastActiveMillis);
        cb.onCounters(items);
        cb.onSyncActivity();
      },
      (err) => handleErr(countersPath, err)
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

// ====================================================================
// FULL 9-COLLECTION CLOUD SNAPSHOT PULL & TWO-WAY MERGE
// ====================================================================

export interface CloudShopSnapshot {
  shopProfile: ShopProfile | null;
  customers: Customer[];
  products: Product[];
  crops: Crop[];
  pests: PestDisease[];
  combinations: ChemicalCombination[];
  combinationTables: CombinationTableRecord[];
  spraySchedules: SprayScheduleRecord[];
  stockLogs: StockLog[];
}

export async function fetchAllCloudCollections(uid: string): Promise<CloudShopSnapshot> {
  const [
    profileSnap,
    custSnap,
    prodSnap,
    cropSnap,
    pestSnap,
    combSnap,
    tableSnap,
    schedSnap,
    logSnap,
  ] = await Promise.all([
    getDoc(doc(db, `users/${uid}/shopMeta`, 'profile')),
    getDocs(query(collection(db, `users/${uid}/customers`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/products`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/crops`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/pests`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/combinations`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/combinationTables`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/spraySchedules`), limit(MAX_SYNC_DOCS))),
    getDocs(query(collection(db, `users/${uid}/stockLogs`), limit(MAX_SYNC_DOCS))),
  ]);

  const shopProfile = profileSnap.exists()
    ? mapShopProfileFromDoc(profileSnap.id, profileSnap.data())
    : null;

  return {
    shopProfile,
    customers: custSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapCustomerFromDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    products: prodSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapProductFromDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    crops: cropSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapCropFromDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    pests: pestSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapPestFromDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    combinations: combSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapCombinationFromDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    combinationTables: tableSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapCombinationTableFromDoc(d.id, d.data()))
      .sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    spraySchedules: schedSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapSprayScheduleFromDoc(d.id, d.data()))
      .sort((a, b) => a.nextSprayDateMillis - b.nextSprayDateMillis),
    stockLogs: logSnap.docs
      .filter((d) => !isSoftDeleted(d.data()))
      .map((d) => mapStockLogFromDoc(d.id, d.data()))
      .sort((a, b) => b.createdAtMillis - a.createdAtMillis),
  };
}

export function mergeByUpdatedMillis<T extends { id: string; updatedAtMillis: number }>(
  localItems: T[],
  cloudItems: T[]
): { merged: T[]; localNewer: T[] } {
  const map = new Map<string, T>();
  const cloudMap = new Map<string, T>();

  for (const c of cloudItems) {
    const safeId = sanitizeFirestoreDocId(c.id);
    const item = { ...c, id: safeId };
    map.set(safeId, item);
    cloudMap.set(safeId, item);
  }

  const localNewer: T[] = [];
  for (const l of localItems) {
    const safeId = sanitizeFirestoreDocId(l.id);
    const localNorm = { ...l, id: safeId };
    const existingCloud = cloudMap.get(safeId);
    if (!existingCloud || localNorm.updatedAtMillis > existingCloud.updatedAtMillis) {
      map.set(safeId, localNorm);
      localNewer.push(localNorm);
    }
  }

  return {
    merged: Array.from(map.values()).sort((a, b) => b.updatedAtMillis - a.updatedAtMillis),
    localNewer,
  };
}

export function mergeStockLogsAppendOnly(
  localLogs: StockLog[],
  cloudLogs: StockLog[]
): { merged: StockLog[]; localMissingInCloud: StockLog[] } {
  const map = new Map<string, StockLog>();
  const cloudIds = new Set<string>();

  for (const c of cloudLogs) {
    const safeId = sanitizeFirestoreDocId(c.id, 'log');
    map.set(safeId, { ...c, id: safeId });
    cloudIds.add(safeId);
  }

  const localMissingInCloud: StockLog[] = [];
  for (const l of localLogs) {
    const safeId = sanitizeFirestoreDocId(l.id, 'log');
    if (!cloudIds.has(safeId)) {
      const normalized = { ...l, id: safeId };
      map.set(safeId, normalized);
      localMissingInCloud.push(normalized);
    }
  }

  return {
    merged: Array.from(map.values()).sort((a, b) => b.createdAtMillis - a.createdAtMillis),
    localMissingInCloud,
  };
}
