import type {
  CropDiagnosisResult,
  OnlineAgronomyResult,
  QrLookupResult,
} from '../types/models';

export async function searchAgronomyOnline(query: string): Promise<OnlineAgronomyResult> {
  const resp = await fetch('/api/agronomy/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Online agronomy search failed.');
  }
  return data as OnlineAgronomyResult;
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
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Crop photo analysis failed.');
  }
  return data as CropDiagnosisResult;
}

export async function lookupQrProduct(rawPayload: string): Promise<QrLookupResult> {
  const resp = await fetch('/api/agronomy/qr-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rawPayload }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Could not extract product data from scanned QR code.');
  }
  return data as QrLookupResult;
}
