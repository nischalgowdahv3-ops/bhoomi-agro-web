import type { Product, ProductLensResult } from '../types/models';

export type MatchTier = 'exact' | 'same_brand' | 'same_chemical' | 'related';

export interface InventoryProductMatch {
  product: Product;
  tier: MatchTier;
  score: number;
  isAvailable: boolean;
  isExactOrBrand: boolean;
  matchLabels: string[];
}

export type SpotlightStatus =
  | 'exact_available'
  | 'exact_out_of_stock'
  | 'alternatives_available'
  | 'not_in_list';

export interface LensMatchSummary {
  matches: InventoryProductMatch[];
  spotlightStatus: SpotlightStatus;
  primaryMatch: InventoryProductMatch | null;
  totalExactUnitsInStock: number;
  availableAlternativeCount: number;
}

const FORMULATION_CODES = new Set([
  'sc',
  'wp',
  'ec',
  'sl',
  'wg',
  'wdg',
  'gr',
  'sg',
  'sp',
  'ew',
  'fs',
  'cs',
  'me',
  'od',
  'zc',
  'ws',
  'ds',
  'df',
  'se',
  'cg',
  'dp',
  'wsp',
  'ww',
  'wv',
  'l',
  'g',
  'ml',
  'kg',
  'gm',
  'ltr',
  'litre',
  'liter',
  'tech',
  'technical',
]);

export function normalizeText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9.+%\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts normalized active chemical ingredients by stripping % strengths
 * and formulation suffixes like SC, WP, EC, SL, WG, WDG, GR, SG, SP, etc.
 */
export function extractActiveChemicals(composition: string): string[] {
  if (!composition || !composition.trim()) return [];
  const segments = composition
    .toLowerCase()
    .split(/[+&/,;]+/)
    .map((seg) => seg.trim())
    .filter(Boolean);

  const actives: string[] = [];
  for (const seg of segments) {
    // Remove percentages (e.g. "18.5%", "17.8 % w/w", "19:19:19" keep npk tokens)
    const stripped = seg
      .replace(/\d+(?:\.\d+)?\s*%(?:\s*w\s*\/?\s*[wv])?/gi, ' ')
      .replace(/\bw\s*\/\s*[wv]\b/gi, ' ')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const words = stripped
      .split(' ')
      .map((w) => w.trim())
      .filter((w) => w.length >= 2 && !FORMULATION_CODES.has(w) && !/^\d+$/.test(w));

    const clean = words.join(' ').trim();
    if (clean.length >= 3) {
      actives.push(clean);
    }
  }
  return Array.from(new Set(actives));
}

/**
 * Extracts normalized pack size tokens like "150ml", "1l", "500g", "1kg".
 */
export function extractPackSize(text: string): string {
  const m = String(text || '')
    .toLowerCase()
    .match(/(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre|liter|g|gm|gms|gram|grams|kg|kgs)\b/);
  if (!m) return '';
  const num = Number(m[1]);
  let unit = m[2];
  if (unit === 'ltr' || unit === 'litre' || unit === 'liter') unit = 'l';
  if (unit === 'gm' || unit === 'gms' || unit === 'gram' || unit === 'grams') unit = 'g';
  if (unit === 'kgs') unit = 'kg';
  // Canonicalize 1000ml -> 1l and 1000g -> 1kg
  if (unit === 'ml' && num === 1000) return '1l';
  if (unit === 'g' && num === 1000) return '1kg';
  return `${num}${unit}`;
}

export function stripPackSize(name: string): string {
  return normalizeText(
    String(name || '').replace(
      /\b\d+(?:\.\d+)?\s*(ml|l|ltr|litre|liter|g|gm|gms|gram|grams|kg|kgs)\b/gi,
      ' '
    )
  );
}

function shareActiveChemical(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  let shared = 0;
  for (const ca of a) {
    const matched = b.some(
      (cb) =>
        cb === ca ||
        (ca.length >= 5 && cb.includes(ca)) ||
        (cb.length >= 5 && ca.includes(cb))
    );
    if (matched) shared += 1;
  }
  return shared;
}

function buildMatchSummary(rawMatches: InventoryProductMatch[]): LensMatchSummary {
  // Strictly sort: available in stock FIRST > exact/same-brand > score descending
  const sorted = [...rawMatches].sort((a, b) => {
    if (a.isAvailable !== b.isAvailable) return a.isAvailable ? -1 : 1;
    if (a.isExactOrBrand !== b.isExactOrBrand) return a.isExactOrBrand ? -1 : 1;
    return b.score - a.score;
  });

  const exactOrBrand = sorted.filter((m) => m.isExactOrBrand);
  const exactAvailable = exactOrBrand.filter((m) => m.isAvailable);
  const availableAlternatives = sorted.filter((m) => !m.isExactOrBrand && m.isAvailable);

  if (exactAvailable.length > 0) {
    return {
      matches: sorted,
      spotlightStatus: 'exact_available',
      primaryMatch: exactAvailable[0],
      totalExactUnitsInStock: exactAvailable.reduce((sum, m) => sum + m.product.stockQuantity, 0),
      availableAlternativeCount: availableAlternatives.length,
    };
  }

  if (exactOrBrand.length > 0) {
    return {
      matches: sorted,
      spotlightStatus: 'exact_out_of_stock',
      primaryMatch: exactOrBrand[0],
      totalExactUnitsInStock: 0,
      availableAlternativeCount: availableAlternatives.length,
    };
  }

  if (availableAlternatives.length > 0) {
    return {
      matches: sorted,
      spotlightStatus: 'alternatives_available',
      primaryMatch: availableAlternatives[0],
      totalExactUnitsInStock: 0,
      availableAlternativeCount: availableAlternatives.length,
    };
  }

  return {
    matches: sorted,
    spotlightStatus: 'not_in_list',
    primaryMatch: sorted[0] || null,
    totalExactUnitsInStock: 0,
    availableAlternativeCount: 0,
  };
}

/**
 * Matches a Gemini Product Lens scan against stored shop inventory.
 */
export function matchInventoryForLens(
  products: Product[],
  lens: ProductLensResult
): LensMatchSummary {
  const lensNameFull = normalizeText(lens.tradeName);
  const lensNameBase = stripPackSize(lens.tradeName);
  const lensCompany = normalizeText(lens.company);
  const lensPack = extractPackSize(lens.packSizeQuantity || lens.tradeName);
  const lensActives = extractActiveChemicals(lens.chemicalComposition);

  const results: InventoryProductMatch[] = [];

  for (const p of products) {
    const pNameFull = normalizeText(p.tradeName);
    const pNameBase = stripPackSize(p.tradeName);
    const pCompany = normalizeText(p.company);
    const pPack = extractPackSize(p.tradeName);
    const pActives = extractActiveChemicals(p.chemicalComposition);

    let score = 0;
    let tier: MatchTier | null = null;
    const matchLabels: string[] = [];

    const exactTradeMatch =
      lensNameBase.length >= 3 &&
      (pNameBase === lensNameBase || pNameFull === lensNameFull);
    const partialTradeMatch =
      !exactTradeMatch &&
      lensNameBase.length >= 4 &&
      (pNameBase.includes(lensNameBase) || lensNameBase.includes(pNameBase));

    const sharedChemCount = shareActiveChemical(lensActives, pActives);
    const companyMatch =
      lensCompany.length >= 3 &&
      pCompany.length >= 3 &&
      (pCompany.includes(lensCompany) || lensCompany.includes(pCompany));
    const packMatch = Boolean(lensPack && pPack && lensPack === pPack);

    if (exactTradeMatch) {
      score += 100;
      tier = 'exact';
      matchLabels.push('Exact Brand');
    } else if (partialTradeMatch) {
      score += 75;
      tier = 'same_brand';
      matchLabels.push('Same Brand');
    }

    if (sharedChemCount > 0) {
      score += sharedChemCount * 45;
      if (!tier) {
        tier = 'same_chemical';
        matchLabels.push('Same Chemical Alternative');
      } else {
        matchLabels.push('Same Chemical');
      }
    }

    if (companyMatch) {
      score += 18;
      if (tier) matchLabels.push('Same Company');
    }

    if (packMatch) {
      score += 15;
      if (tier) matchLabels.push(`Pack ${lensPack}`);
    }

    if (tier && score >= 40) {
      results.push({
        product: p,
        tier,
        score,
        isAvailable: p.stockQuantity > 0,
        isExactOrBrand: tier === 'exact' || tier === 'same_brand',
        matchLabels,
      });
    }
  }

  return buildMatchSummary(results);
}

/**
 * Matches a Product Lens text search query against stored shop inventory
 * across tradeName, chemicalComposition, company, barcode, and category.
 */
export function matchInventoryForLensSearch(
  products: Product[],
  rawQuery: string
): LensMatchSummary {
  const q = normalizeText(rawQuery);
  if (!q) {
    return {
      matches: [],
      spotlightStatus: 'not_in_list',
      primaryMatch: null,
      totalExactUnitsInStock: 0,
      availableAlternativeCount: 0,
    };
  }

  const qBase = stripPackSize(rawQuery);
  const qActives = extractActiveChemicals(rawQuery);
  const qTokens = q.split(' ').filter((t) => t.length >= 2);

  const results: InventoryProductMatch[] = [];

  for (const p of products) {
    const pName = normalizeText(p.tradeName);
    const pNameBase = stripPackSize(p.tradeName);
    const pComp = normalizeText(p.chemicalComposition);
    const pCompany = normalizeText(p.company);
    const pCat = normalizeText(p.category);
    const pBarcode = normalizeText(p.barcode);
    const pActives = extractActiveChemicals(p.chemicalComposition);

    let score = 0;
    let tier: MatchTier | null = null;
    const matchLabels: string[] = [];

    if (pBarcode && (pBarcode === q || pBarcode.includes(q))) {
      score += 110;
      tier = 'exact';
      matchLabels.push('Barcode Match');
    } else if (pName === q || (qBase.length >= 3 && pNameBase === qBase)) {
      score += 105;
      tier = 'exact';
      matchLabels.push('Exact Trade Name');
    } else if (pName.includes(q) || (qBase.length >= 3 && pNameBase.includes(qBase))) {
      score += 85;
      tier = 'same_brand';
      matchLabels.push('Trade Name Match');
    }

    const chemDirect = pComp.includes(q);
    const chemActiveShared = shareActiveChemical(qActives, pActives);
    if (chemDirect || chemActiveShared > 0) {
      score += chemDirect ? 70 : chemActiveShared * 55;
      if (!tier) {
        tier = 'same_chemical';
        matchLabels.push('Chemical Match');
      } else {
        matchLabels.push('Chemical Match');
      }
    }

    if (pCompany.includes(q)) {
      score += 45;
      if (!tier) {
        tier = 'related';
        matchLabels.push('Company Match');
      } else {
        matchLabels.push('Company');
      }
    }

    if (pCat.includes(q)) {
      score += 35;
      if (!tier) {
        tier = 'related';
        matchLabels.push('Category Match');
      }
    }

    // Multi-word fuzzy match (e.g. "fmc coragen" or "syngenta amistar")
    if (!tier && qTokens.length >= 2) {
      const haystack = `${pName} ${pComp} ${pCompany} ${pCat}`;
      const matchedTokens = qTokens.filter((tok) => haystack.includes(tok));
      if (matchedTokens.length === qTokens.length) {
        score += 65;
        tier = pName.includes(qTokens[0]) || pName.includes(qTokens[1]) ? 'same_brand' : 'same_chemical';
        matchLabels.push('Multi-Keyword Match');
      }
    }

    if (tier) {
      results.push({
        product: p,
        tier,
        score,
        isAvailable: p.stockQuantity > 0,
        isExactOrBrand: tier === 'exact' || tier === 'same_brand',
        matchLabels,
      });
    }
  }

  return buildMatchSummary(results);
}

/**
 * Detects if a pasted/typed string looks like a QR URL, Bhoomi QR JSON, or GS1 link
 * (only those should route to QR flow when user is in Product Lens mode).
 */
export function isQrOrUrlPayload(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (/^https?:\/\//i.test(s)) return true;
  if (s.startsWith('{') && s.endsWith('}')) return true;
  if (/^bhoomi:/i.test(s)) return true;
  if (/(?:\/01\/|\(01\))\d{8,14}/.test(s)) return true;
  return false;
}

// ====================================================================
// FAST IMAGE RESIZE (MAX 640px, JPEG 0.75) + IN-MEMORY HASH CACHE
// ====================================================================

const lensResultCache = new Map<string, ProductLensResult>();
const MAX_LENS_CACHE = 30;

export function getCachedLensResult(hash: string): ProductLensResult | undefined {
  return lensResultCache.get(hash);
}

export function setCachedLensResult(hash: string, result: ProductLensResult): void {
  if (lensResultCache.size >= MAX_LENS_CACHE) {
    const oldestKey = lensResultCache.keys().next().value;
    if (oldestKey) lensResultCache.delete(oldestKey);
  }
  lensResultCache.set(hash, result);
}

export async function hashBase64Image(base64: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const data = new TextEncoder().encode(base64);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fall through
    }
  }
  let h = 2166136261;
  const step = Math.max(1, Math.floor(base64.length / 4096));
  for (let i = 0; i < base64.length; i += step) {
    h ^= base64.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${base64.length}_${(h >>> 0).toString(36)}`;
}

export function captureVideoFrameFast(
  video: HTMLVideoElement,
  maxDim = 640,
  quality = 0.75
): { base64: string; mimeType: string; dataUrl: string } | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const w = Math.max(1, Math.round(vw * scale));
  const h = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] || '';
  return { base64, mimeType: 'image/jpeg', dataUrl };
}

export async function compressImageFileFast(
  file: File,
  maxDim = 640,
  quality = 0.75
): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(url);
        resolve({
          base64: dataUrl.split(',')[1] || '',
          mimeType: 'image/jpeg',
          dataUrl,
        });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read selected image file'));
    };
    img.src = url;
  });
}
