import type {
  CropDiagnosisResult,
  OnlineAgronomyResult,
  ProductLensResult,
  QrLookupResult,
} from '../types/models';

async function parseApiResponse<T>(resp: Response, fallbackMsg: string): Promise<T> {
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!resp.ok) {
      throw new Error(
        resp.status === 502 || resp.status === 503 || resp.status === 504
          ? 'Server is waking up or busy. Please wait 5 seconds and try again.'
          : fallbackMsg
      );
    }
  }
  if (!resp.ok) {
    throw new Error(typeof data.error === 'string' && data.error ? data.error : fallbackMsg);
  }
  return data as T;
}

export async function searchAgronomyOnline(query: string): Promise<OnlineAgronomyResult> {
  const resp = await fetch('/api/agronomy/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  return parseApiResponse<OnlineAgronomyResult>(resp, 'Online agronomy search failed.');
}

export async function diagnoseCropPhoto(
  imageBase64: string,
  mimeType: string,
  cropHint?: string
): Promise<CropDiagnosisResult> {
  const resp = await fetch('/api/agronomy/diagnose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType, cropHint }),
  });
  return parseApiResponse<CropDiagnosisResult>(resp, 'Crop photo analysis failed.');
}

export async function lookupQrProduct(rawPayload: string): Promise<QrLookupResult> {
  const resp = await fetch('/api/agronomy/qr-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rawPayload }),
  });
  return parseApiResponse<QrLookupResult>(
    resp,
    'Could not extract product data from scanned QR code.'
  );
}

export async function identifyProductLensPhoto(
  imageBase64: string,
  mimeType: string
): Promise<ProductLensResult> {
  const resp = await fetch('/api/agronomy/product-lens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  return parseApiResponse<ProductLensResult>(
    resp,
    'Could not identify agricultural product from image.'
  );
}
