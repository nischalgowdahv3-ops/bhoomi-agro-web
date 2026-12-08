import React, { useMemo, useRef, useState } from 'react';
import { Bug, Edit2, ImagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createId,
  PEST_RECORD_TYPES,
  SEVERITY_LEVELS,
  type PestDisease,
  type PestRecordType,
  type SeverityLevel,
} from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';
import { SuggestionInput, type SuggestionOption } from '../components/ui/SuggestionInput';
import { SUGGESTED_CROPS, SUGGESTED_PESTS_DISEASES } from '../data/agroSuggestions';

async function fileToThumbnailDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const max = 800;
        let { width, height } = img;
        if (width > max || height > max) {
          if (width >= height) {
            height = Math.round((height * max) / width);
            width = max;
          } else {
            width = Math.round((width * max) / height);
            height = max;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const emptyPest = () => ({
  name: '',
  recordType: 'Pest' as PestRecordType,
  affectedCrops: '',
  symptoms: '',
  recommendedControl: '',
  severity: 'Medium' as SeverityLevel,
  imagePaths: [] as string[],
});

export const PestsScreen: React.FC = () => {
  const { pests, crops, savePest, removePest, navigate, showToast } = useApp();

  const pestNameSuggestions = useMemo<SuggestionOption[]>(
    () =>
      Array.from(new Set([...pests.map((p) => p.name), ...SUGGESTED_PESTS_DISEASES]))
        .filter(Boolean)
        .map((value) => ({ value })),
    [pests]
  );

  const affectedCropSuggestions = useMemo<SuggestionOption[]>(
    () =>
      Array.from(new Set([...crops.map((c) => c.name), ...SUGGESTED_CROPS]))
        .filter(Boolean)
        .map((value) => ({ value })),
    [crops]
  );

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | PestRecordType>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PestDisease | null>(null);
  const [form, setForm] = useState(emptyPest());
  const [deleteTarget, setDeleteTarget] = useState<PestDisease | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pests.filter((p) => {
      if (typeFilter !== 'All' && p.recordType !== typeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.affectedCrops.toLowerCase().includes(q) ||
        p.symptoms.toLowerCase().includes(q) ||
        p.recommendedControl.toLowerCase().includes(q)
      );
    });
  }, [pests, search, typeFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyPest());
    setModalOpen(true);
  };

  const openEdit = (p: PestDisease) => {
    setEditing(p);
    setForm({
      name: p.name,
      recordType: p.recordType,
      affectedCrops: p.affectedCrops,
      symptoms: p.symptoms,
      recommendedControl: p.recommendedControl,
      severity: p.severity,
      imagePaths: [...(p.imagePaths || [])],
    });
    setModalOpen(true);
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const urls = await Promise.all(files.map(fileToThumbnailDataUrl));
      setForm((prev) => ({ ...prev, imagePaths: [...prev.imagePaths, ...urls] }));
    } catch {
      showToast('Some photos could not be loaded', 'error');
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const now = Date.now();
    const record: PestDisease = {
      id: editing ? editing.id : createId('pest'),
      name: form.name.trim(),
      recordType: form.recordType,
      affectedCrops: form.affectedCrops.trim(),
      symptoms: form.symptoms.trim(),
      recommendedControl: form.recommendedControl.trim(),
      severity: form.severity,
      imagePaths: form.imagePaths,
      createdAtMillis: editing ? editing.createdAtMillis : now,
      updatedAtMillis: now,
    };
    await savePest(record);
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pests & Diseases"
        subtitle={`${pests.length} records with multi-photo galleries`}
        onBack={() => navigate('home')}
        rightAction={
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-4 rounded-2xl app-primary-bg font-semibold text-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        }
      />

      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pest, disease, crop, or symptom..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl app-surface border app-border text-sm"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {(['All', ...PEST_RECORD_TYPES] as const).map((rt) => (
            <button
              key={rt}
              type="button"
              onClick={() => setTypeFilter(rt)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap border ${
                typeFilter === rt ? 'app-primary-bg border-transparent' : 'app-surface app-border'
              }`}
            >
              {rt}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<Bug className="w-7 h-7" />}
          title={pests.length === 0 ? 'No Pest or Disease Records Yet' : 'No Matching Records'}
          description="Add pests, diseases, weeds, or nutrient deficiencies with field photos — or save directly from the AI Photo Scanner."
          actionLabel={pests.length === 0 ? 'Add First Record' : undefined}
          onAction={pests.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {filtered.map((p) => (
            <div key={p.id} className="rounded-[18px] app-surface border app-border p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="badge-info px-2 py-0.5 rounded text-[11px] font-bold">
                      {p.recordType}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        p.severity === 'High'
                          ? 'badge-danger'
                          : p.severity === 'Medium'
                          ? 'badge-warning'
                          : 'badge-success'
                      }`}
                    >
                      {p.severity}
                    </span>
                  </div>
                  <h3 className="text-base font-bold mt-1">{p.name}</h3>
                  {p.affectedCrops && (
                    <p className="text-xs app-text-muted">Crops: {p.affectedCrops}</p>
                  )}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="min-h-[40px] min-w-[40px] rounded-xl app-surface-variant flex items-center justify-center"
                    aria-label={`Edit ${p.name}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    className="min-h-[40px] min-w-[40px] rounded-xl badge-danger flex items-center justify-center"
                    aria-label={`Delete ${p.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {p.symptoms && (
                <p className="text-xs leading-relaxed">
                  <strong>Symptoms:</strong> {p.symptoms}
                </p>
              )}
              {p.recommendedControl && (
                <p className="text-xs leading-relaxed whitespace-pre-line rounded-xl app-surface-variant p-2.5">
                  <strong>Control:</strong> {p.recommendedControl}
                </p>
              )}

              {p.imagePaths && p.imagePaths.length > 0 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar pt-1">
                  {p.imagePaths.map((src, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightboxImg(src)}
                      className="w-16 h-16 rounded-xl overflow-hidden border app-border shrink-0"
                    >
                      <img src={src} alt={`${p.name} photo ${idx + 1}`} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Pest Modal */}
      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Pest / Disease' : 'Add Pest / Disease'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Name *</label>
            <SuggestionInput
              required
              value={form.name}
              onChange={(val) => setForm({ ...form, name: val })}
              suggestions={pestNameSuggestions}
              placeholder="e.g. Leaf Blast, Fall Armyworm, Zinc Deficiency"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Type</label>
              <select
                value={form.recordType}
                onChange={(e) => setForm({ ...form, recordType: e.target.value as PestRecordType })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              >
                {PEST_RECORD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Severity</label>
              <select
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value as SeverityLevel })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              >
                {SEVERITY_LEVELS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Affected Crops</label>
            <SuggestionInput
              multiSeparator=","
              value={form.affectedCrops}
              onChange={(val) => setForm({ ...form, affectedCrops: val })}
              suggestions={affectedCropSuggestions}
              placeholder="e.g. Paddy, Maize, Tomato"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Symptoms</label>
            <textarea
              rows={2}
              value={form.symptoms}
              onChange={(e) => setForm({ ...form, symptoms: e.target.value })}
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Recommended Control</label>
            <textarea
              rows={3}
              value={form.recommendedControl}
              onChange={(e) => setForm({ ...form, recommendedControl: e.target.value })}
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          {/* Multi-photo upload gallery */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold app-text-muted">
                Field Photos ({form.imagePaths.length})
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4 app-primary-text" /> Add Photos
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleUploadPhotos}
                className="hidden"
              />
            </div>

            {form.imagePaths.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.imagePaths.map((src, idx) => (
                  <div key={idx} className="relative w-16 h-16 rounded-xl overflow-hidden border app-border">
                    <img src={src} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          imagePaths: prev.imagePaths.filter((_, i) => i !== idx),
                        }))
                      }
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                      aria-label="Remove photo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm">
            {editing ? 'Update Record' : 'Save Record'}
          </button>
        </form>
      </ModalSheet>

      {/* Photo Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <img
            src={lightboxImg}
            alt="Full-size field photo"
            className="max-w-full max-h-[85dvh] rounded-2xl object-contain"
          />
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Record"
        message={`Delete "${deleteTarget?.name}" from Pests & Diseases?`}
        onConfirm={async () => {
          if (deleteTarget) await removePest(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
