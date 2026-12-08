import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Package,
  Save,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { diagnoseCropPhoto } from '../services/agronomyApi';
import {
  createId,
  formatCurrency,
  type CropDiagnosisResult,
  type PestDisease,
  type PestRecordType,
} from '../types/models';
import { PageHeader } from '../components/ui/CommonUI';

async function compressImageFile(file: File): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processor unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ dataUrl, base64, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface DiseaseScannerScreenProps {
  pendingFile: File | null;
  onClearPendingFile: () => void;
}

export const DiseaseScannerScreen: React.FC<DiseaseScannerScreenProps> = ({
  pendingFile,
  onClearPendingFile,
}) => {
  const { products, savePest, navigate, showToast } = useApp();

  const [cropHint, setCropHint] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CropDiagnosisResult | null>(null);
  const [saved, setSaved] = useState(false);

  const cameraRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const runDiagnosis = async (b64: string, mime: string, hint: string) => {
    setAnalyzing(true);
    setError(null);
    setResult(null);
    setSaved(false);
    try {
      const diag = await diagnoseCropPhoto(b64, mime, hint);
      setResult(diag);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Diagnosis failed.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const processFile = async (file: File) => {
    try {
      const compressed = await compressImageFile(file);
      setPreviewUrl(compressed.dataUrl);
      setImageBase64(compressed.base64);
      setMimeType(compressed.mimeType);
      await runDiagnosis(compressed.base64, compressed.mimeType, cropHint);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process image.');
    }
  };

  useEffect(() => {
    if (pendingFile) {
      processFile(pendingFile);
      onClearPendingFile();
    }
  }, [pendingFile]);

  const matchedProducts = useMemo(() => {
    if (!result || !result.recommendedChemicals.length) return [];
    const tokens = result.recommendedChemicals
      .flatMap((chem) => chem.toLowerCase().split(/[\s,+()/]+/))
      .filter((t) => t.length >= 4);

    return products.filter((p) => {
      const hay = `${p.tradeName} ${p.chemicalComposition} ${p.category}`.toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    });
  }, [result, products]);

  const handleSaveToPestDb = async () => {
    if (!result) return;
    const now = Date.now();
    const recordType: PestRecordType =
      result.recordType === 'Healthy' ? 'Disease' : result.recordType;
    const record: PestDisease = {
      id: createId('pest'),
      name: result.diseaseOrPestName,
      recordType,
      affectedCrops: result.cropName,
      symptoms: result.visibleSymptoms,
      recommendedControl: `${result.recommendedCure}\nChemicals: ${result.recommendedChemicals.join(', ')}\nDosage: ${result.dosagePerLitre} (${result.dosagePerAcre})\nPrevention: ${result.preventiveMeasures}`,
      severity: result.severity,
      imagePaths: previewUrl ? [previewUrl] : [],
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await savePest(record);
    setSaved(true);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Crop Disease & Pest Scanner"
        subtitle="AI Vision leaf & pest diagnostics"
        onBack={() => navigate('home')}
      />

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) processFile(f);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={uploadRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) processFile(f);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Capture / Upload Controls */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div>
          <label className="block text-xs font-semibold app-text-muted mb-1.5">
            Optional Crop Name (improves diagnosis accuracy)
          </label>
          <input
            type="text"
            value={cropHint}
            onChange={(e) => setCropHint(e.target.value)}
            placeholder="e.g. Paddy, Sugarcane, Tomato, Chilli, Ragi..."
            className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            disabled={analyzing}
            className="min-h-[50px] rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Camera className="w-4 h-4" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            disabled={analyzing}
            className="min-h-[50px] rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Upload className="w-4 h-4 app-primary-text" />
            <span>Upload Photo</span>
          </button>
        </div>

        {previewUrl && (
          <div className="relative rounded-2xl overflow-hidden border app-border bg-black/5">
            <img
              src={previewUrl}
              alt="Scanned crop leaf or pest"
              className="w-full max-h-72 object-contain mx-auto"
            />
            {!analyzing && imageBase64 && (
              <button
                type="button"
                onClick={() => runDiagnosis(imageBase64, mimeType, cropHint)}
                className="absolute bottom-3 right-3 px-3.5 min-h-[40px] rounded-xl app-primary-bg text-xs font-semibold flex items-center gap-1.5 shadow-md"
              >
                <Sparkles className="w-3.5 h-3.5" /> Re-Analyze
              </button>
            )}
          </div>
        )}
      </section>

      {analyzing && (
        <div className="rounded-[20px] app-surface border app-border p-6 flex flex-col items-center text-center gap-3">
          <Loader2 className="w-8 h-8 app-primary-text animate-spin" />
          <div>
            <p className="font-bold text-sm">Analyzing crop leaf & pest symptoms...</p>
            <p className="text-xs app-text-muted mt-0.5">
              Identifying issue, severity, Indian agrochemical cure & shop inventory matches
            </p>
          </div>
        </div>
      )}

      {error && <div className="rounded-2xl badge-danger p-4 text-sm font-medium">{error}</div>}

      {result && (
        <section className="space-y-4">
          <div className="rounded-[20px] app-surface border app-border p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1.5">
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                      result.recordType === 'Healthy'
                        ? 'badge-success'
                        : result.severity === 'High'
                        ? 'badge-danger'
                        : result.severity === 'Medium'
                        ? 'badge-warning'
                        : 'badge-info'
                    }`}
                  >
                    {result.recordType} · {result.severity} Severity
                  </span>
                  <span className="text-xs app-text-muted font-medium">
                    Confidence: {result.confidence}
                  </span>
                </div>
                <h2 className="text-xl font-extrabold">{result.diseaseOrPestName}</h2>
                <p className="text-xs app-text-muted mt-0.5">Detected Crop: {result.cropName}</p>
              </div>
              <ShieldCheck className="w-7 h-7 app-primary-text shrink-0" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="rounded-2xl app-surface-variant p-3.5">
                <p className="text-xs font-bold app-text-muted mb-1">Dosage per Litre</p>
                <p className="text-sm font-bold font-mono-num">{result.dosagePerLitre || '—'}</p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3.5">
                <p className="text-xs font-bold app-text-muted mb-1">Dosage per Acre</p>
                <p className="text-sm font-bold font-mono-num">{result.dosagePerAcre || '—'}</p>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs font-bold app-text-muted mb-1">Visible Symptoms</p>
                <p className="leading-relaxed">{result.visibleSymptoms}</p>
              </div>
              <div>
                <p className="text-xs font-bold app-text-muted mb-1">Recommended Cure</p>
                <p className="leading-relaxed">{result.recommendedCure}</p>
              </div>
              <div>
                <p className="text-xs font-bold app-text-muted mb-1.5">Recommended Technical Chemicals</p>
                <div className="flex flex-wrap gap-2">
                  {result.recommendedChemicals.map((c, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg app-surface-variant border app-border text-xs font-semibold"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-bold app-text-muted mb-1">Preventive Measures</p>
                <p className="leading-relaxed">{result.preventiveMeasures}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveToPestDb}
              disabled={saved}
              className="w-full min-h-[48px] rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {saved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span>{saved ? 'Saved to Pest & Disease Database' : 'Save to Pest & Disease Database'}</span>
            </button>
          </div>

          {/* Matching Shop Products */}
          <div className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Package className="w-4 h-4 app-primary-text" />
                Matching Shop Products ({matchedProducts.length})
              </h3>
              <button
                type="button"
                onClick={() => navigate('products')}
                className="text-xs font-semibold app-primary-text"
              >
                View All
              </button>
            </div>

            {matchedProducts.length === 0 ? (
              <p className="text-xs app-text-muted">
                No products in your current shop inventory match these recommended technical chemicals yet. Add matching products in Products to see live stock here.
              </p>
            ) : (
              <div className="divide-y divide-[var(--outline)]/50">
                {matchedProducts.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{p.tradeName}</p>
                      <p className="text-xs app-text-muted truncate">
                        {p.chemicalComposition} · {p.dosage || 'See label'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold font-mono-num">{formatCurrency(p.sellingPrice)}</p>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono-num ${
                          p.stockQuantity > 0 ? 'badge-success' : 'badge-danger'
                        }`}
                      >
                        Stock: {p.stockQuantity}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
