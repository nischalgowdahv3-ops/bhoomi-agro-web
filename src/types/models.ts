export const BRAND_LOGO_URL = '/logo.jpg';

export const PRODUCT_CATEGORIES = [
  'Insecticides',
  'Fungicides',
  'Bactericides',
  'Herbicides',
  'Fertilizers',
  'Micronutrients',
  'Seeds',
  'Organic Products',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const CROP_SEASONS = ['Winter', 'Summer', 'Monsoon'] as const;
export type CropSeason = (typeof CROP_SEASONS)[number];

export const PEST_RECORD_TYPES = ['Pest', 'Disease', 'Weed', 'Deficiency'] as const;
export type PestRecordType = (typeof PEST_RECORD_TYPES)[number];

export const SEVERITY_LEVELS = ['Low', 'Medium', 'High'] as const;
export type SeverityLevel = (typeof SEVERITY_LEVELS)[number];

export const STOCK_MOVEMENT_TYPES = ['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT'] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const AUTOCOMPLETE_COMPANIES = [
  'Syngenta',
  'Bayer',
  'UPL',
  'Corteva',
  'FMC',
  'BASF',
  'Dhanuka',
  'Coromandel',
  'PI Industries',
  'Rallis India',
  'Indofil',
  'Godrej Agrovet',
  'Sumitomo',
  'Crystal Crop',
  'Adama',
  'IFFCO',
] as const;

export const AUTOCOMPLETE_COMPOSITIONS = [
  'Imidacloprid 17.8% SL',
  'Chlorantraniliprole 18.5% SC',
  'Thiamethoxam 25% WG',
  'Emamectin Benzoate 5% SG',
  'Lambda-Cyhalothrin 5% EC',
  'Fipronil 5% SC',
  'Acetamiprid 20% SP',
  'Spinosad 45% SC',
  'Azoxystrobin 11% + Tebuconazole 18.3% SC',
  'Mancozeb 75% WP',
  'Carbendazim 50% WP',
  'Carbendazim 12% + Mancozeb 63% WP',
  'Copper Oxychloride 50% WP',
  'Propiconazole 25% EC',
  'Hexaconazole 5% EC',
  'Sulphur 80% WDG',
  'Glyphosate 41% SL',
  'Paraquat Dichloride 24% SL',
  'Pendimethalin 30% EC',
  'NPK 19:19:19',
  'NPK 00:52:34',
  'NPK 13:00:45',
  'Humic Acid 98%',
  'Seaweed Extract',
  'Gibberellic Acid 0.001% L',
  'Boron 20%',
  'Chelated Zinc EDTA 12%',
] as const;

export const AUTOCOMPLETE_DOSAGES = [
  '0.3 ml/L',
  '0.5 ml/L',
  '1 ml/L',
  '1.5 ml/L',
  '2 ml/L',
  '2.5 ml/L',
  '3 ml/L',
  '5 ml/L',
  '0.5 g/L',
  '1 g/L',
  '2 g/L',
  '2.5 g/L',
  '3 g/L',
  '5 g/L',
] as const;

export type ThemeId =
  | 'Cream'
  | 'Pure White'
  | 'Vibrant Green'
  | 'Sky Blue'
  | 'Warm Peach'
  | 'Lavender'
  | 'Dark Slate';

export interface ThemeConfig {
  id: ThemeId;
  label: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceVariant: string;
  outline: string;
  primary: string;
  primaryText: string;
  text: string;
  textMuted: string;
}

export const UI_THEMES: Record<ThemeId, ThemeConfig> = {
  Cream: {
    id: 'Cream',
    label: 'Cream',
    isDark: false,
    bg: '#FAF5EB',
    surface: '#FFFBF2',
    surfaceVariant: '#F3EBDC',
    outline: '#D9CCB4',
    primary: '#129447',
    primaryText: '#FFFFFF',
    text: '#1F1B16',
    textMuted: '#635B50',
  },
  'Pure White': {
    id: 'Pure White',
    label: 'Pure White',
    isDark: false,
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceVariant: '#F4F6F8',
    outline: '#E2E8F0',
    primary: '#129447',
    primaryText: '#FFFFFF',
    text: '#111827',
    textMuted: '#64748B',
  },
  'Vibrant Green': {
    id: 'Vibrant Green',
    label: 'Vibrant Green',
    isDark: false,
    bg: '#ECFDF5',
    surface: '#FFFFFF',
    surfaceVariant: '#D1FAE5',
    outline: '#A7F3D0',
    primary: '#16A34A',
    primaryText: '#FFFFFF',
    text: '#064E3B',
    textMuted: '#047857',
  },
  'Sky Blue': {
    id: 'Sky Blue',
    label: 'Sky Blue',
    isDark: false,
    bg: '#EFF6FF',
    surface: '#FFFFFF',
    surfaceVariant: '#DBEAFE',
    outline: '#BFDBFE',
    primary: '#2563EB',
    primaryText: '#FFFFFF',
    text: '#0F172A',
    textMuted: '#475569',
  },
  'Warm Peach': {
    id: 'Warm Peach',
    label: 'Warm Peach',
    isDark: false,
    bg: '#FFF7ED',
    surface: '#FFFBF7',
    surfaceVariant: '#FFEDD5',
    outline: '#FED7AA',
    primary: '#EA580C',
    primaryText: '#FFFFFF',
    text: '#29170D',
    textMuted: '#7C4D33',
  },
  Lavender: {
    id: 'Lavender',
    label: 'Lavender',
    isDark: false,
    bg: '#F5F3FF',
    surface: '#FFFFFF',
    surfaceVariant: '#EDE9FE',
    outline: '#DDD6FE',
    primary: '#7C3AED',
    primaryText: '#FFFFFF',
    text: '#1E1B4B',
    textMuted: '#5B5482',
  },
  'Dark Slate': {
    id: 'Dark Slate',
    label: 'Dark Slate',
    isDark: true,
    bg: '#0B1120',
    surface: '#141E30',
    surfaceVariant: '#1E293B',
    outline: '#334155',
    primary: '#34D399',
    primaryText: '#052E16',
    text: '#F1F5F9',
    textMuted: '#94A3B8',
  },
};

export interface Customer {
  id: string;
  customerId: string;
  name: string;
  phoneNumber: string;
  alternatePhone: string;
  address: string;
  village: string;
  taluk: string;
  district: string;
  pinCode: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface Product {
  id: string;
  tradeName: string;
  company: string;
  category: ProductCategory;
  chemicalComposition: string;
  dosage: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  expiryDate: string; // YYYY-MM-DD or ''
  barcode: string; // up to 80 chars
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface Crop {
  id: string;
  name: string;
  scientificName: string;
  season: CropSeason;
  durationDays: number;
  soilType: string;
  stageNotes: string;
  winterDiseases: string;
  summerDiseases: string;
  monsoonDiseases: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface PestDisease {
  id: string;
  name: string;
  recordType: PestRecordType;
  affectedCrops: string;
  symptoms: string;
  recommendedControl: string;
  severity: SeverityLevel;
  imagePaths: string[];
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface ChemicalCombination {
  id: string;
  productNames: string;
  chemicalComposition: string;
  targetPestOrDisease: string;
  dosagePerLitre: string;
  dosagePerAcre: string;
  notes: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface StockLog {
  id: string;
  productId: string;
  productName: string;
  movementType: StockMovementType;
  quantityDelta: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  performedByEmail: string;
  createdAtMillis: number;
}

export interface CombinationTableRecord {
  id: string;
  cropId: string;
  cropName: string;
  diseaseName: string;
  rowLabels: string[];
  columnHeaders: string[];
  cells: string[][];
  updatedAtMillis: number;
}

export interface SprayScheduleRecord {
  id: string;
  farmerName: string;
  farmerPhone: string;
  cropName: string;
  diseaseOrPest: string;
  productsUsed: string;
  areaAcres: number;
  sprayDateMillis: number;
  repeatIntervalDays: number;
  nextSprayDateMillis: number;
  phiDays: number;
  safeHarvestDateMillis: number;
  status: 'SCHEDULED' | 'COMPLETED';
  notes: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface ShopProfile {
  id: string;
  ownerName: string;
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  licenseInfo: string;
  shopLogo?: string;
  lowStockThreshold: number;
  expiryWarningDays: number;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface WeatherLocation {
  name: string;
  region: string;
  latitude: number;
  longitude: number;
}

export interface CloudBackupMeta {
  lastBackupMillis: number | null;
  accountEmail: string;
  deviceLabel: string;
  autoBackup?: boolean;
  counterDeviceId?: string;
}

export type CounterPlatform = 'ios-pwa' | 'web' | 'android';

export interface CounterDevice {
  id: string;
  counterName: string;
  deviceModel: string;
  platform: CounterPlatform | string;
  status: 'ONLINE' | 'OFFLINE';
  lastActiveMillis: number;
}

export interface ProductLensResult {
  isAgroProduct: boolean;
  tradeName: string;
  company: string;
  category: ProductCategory;
  chemicalComposition: string;
  packSizeQuantity: string;
  dosage: string;
  mrpPrice: number;
  expiryDate: string;
  targetCropsAndPests: string;
  keyHighlights: string[];
  confidence: string;
}

export interface OnlineAgronomyResult {
  title: string;
  category: ProductCategory;
  company: string;
  chemicalComposition: string;
  dosagePerLitre: string;
  dosagePerAcre: string;
  targetPestsOrDiseases: string;
  compatibleCrops: string;
  summary: string;
  safetyNotes: string;
}

export interface CropDiagnosisResult {
  diseaseOrPestName: string;
  recordType: 'Disease' | 'Pest' | 'Deficiency' | 'Weed' | 'Healthy';
  cropName: string;
  severity: SeverityLevel;
  confidence: string;
  visibleSymptoms: string;
  recommendedCure: string;
  recommendedChemicals: string[];
  dosagePerLitre: string;
  dosagePerAcre: string;
  preventiveMeasures: string;
}

export interface QrLookupResult {
  tradeName: string;
  company: string;
  category: ProductCategory;
  chemicalComposition: string;
  dosage: string;
  sellingPrice: number;
  expiryDate: string;
  barcode: string;
  batchNumber: string;
}

export interface FullShopBackup {
  version: number;
  exportedAtMillis: number;
  shopProfile: ShopProfile;
  weatherLocation: WeatherLocation;
  theme: ThemeId;
  customers: Customer[];
  products: Product[];
  crops: Crop[];
  pests: PestDisease[];
  combinations: ChemicalCombination[];
  stockLogs: StockLog[];
  combinationTables: CombinationTableRecord[];
  spraySchedules: SprayScheduleRecord[];
}

export type AppRoute =
  | 'home'
  | 'customers'
  | 'products'
  | 'stock'
  | 'settings'
  | 'qr'
  | 'spray-tools'
  | 'weather'
  | 'cloud-backup'
  | 'combination-table'
  | 'crops'
  | 'pests'
  | 'chemical-mixes'
  | 'excel'
  | 'disease-scanner';

export const DEFAULT_SHOP_PROFILE: ShopProfile = {
  id: 'default-shop-profile',
  ownerName: 'Shop Owner',
  shopName: 'Bhoomi Agro Traders',
  shopPhone: '',
  shopAddress: '',
  licenseInfo: '',
  lowStockThreshold: 10,
  expiryWarningDays: 30,
  createdAtMillis: Date.now(),
  updatedAtMillis: Date.now(),
};

export const DEFAULT_WEATHER_LOCATION: WeatherLocation = {
  name: 'Mandya',
  region: 'Karnataka, India',
  latitude: 12.5218,
  longitude: 76.8951,
};

export const DEFAULT_THEME: ThemeId = 'Cream';

export function createId(prefix = 'rec'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getExpiryStatus(
  expiryDate: string,
  warningDays: number
): 'none' | 'expired' | 'expiring' | 'valid' {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'none';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime())) return 'none';
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= warningDays) return 'expiring';
  return 'valid';
}

export function formatCurrency(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatDateShort(millis: number): string {
  return new Date(millis).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateInput(millis: number): string {
  const d = new Date(millis);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
