import React, { useMemo, useState } from 'react';
import { Edit2, Leaf, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { createId, CROP_SEASONS, type Crop, type CropSeason } from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';
import { SuggestionInput, type SuggestionOption } from '../components/ui/SuggestionInput';
import { SUGGESTED_CROPS } from '../data/agroSuggestions';

const emptyCrop = () => ({
  name: '',
  scientificName: '',
  season: 'Monsoon' as CropSeason,
  durationDays: '120',
  soilType: '',
  stageNotes: '',
  winterDiseases: '',
  summerDiseases: '',
  monsoonDiseases: '',
});

export const CropsScreen: React.FC = () => {
  const { crops, saveCrop, removeCrop, navigate } = useApp();
  const cropNameSuggestions = useMemo<SuggestionOption[]>(
    () => SUGGESTED_CROPS.map((value) => ({ value })),
    []
  );
  const [search, setSearch] = useState('');
  const [seasonFilter, setSeasonFilter] = useState<'All' | CropSeason>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Crop | null>(null);
  const [form, setForm] = useState(emptyCrop());
  const [deleteTarget, setDeleteTarget] = useState<Crop | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return crops.filter((c) => {
      if (seasonFilter !== 'All' && c.season !== seasonFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.scientificName.toLowerCase().includes(q) ||
        c.soilType.toLowerCase().includes(q) ||
        c.winterDiseases.toLowerCase().includes(q) ||
        c.summerDiseases.toLowerCase().includes(q) ||
        c.monsoonDiseases.toLowerCase().includes(q)
      );
    });
  }, [crops, search, seasonFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyCrop());
    setModalOpen(true);
  };

  const openEdit = (c: Crop) => {
    setEditing(c);
    setForm({
      name: c.name,
      scientificName: c.scientificName,
      season: c.season,
      durationDays: String(c.durationDays || ''),
      soilType: c.soilType,
      stageNotes: c.stageNotes,
      winterDiseases: c.winterDiseases,
      summerDiseases: c.summerDiseases,
      monsoonDiseases: c.monsoonDiseases,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const now = Date.now();
    const record: Crop = {
      id: editing ? editing.id : createId('crop'),
      name: form.name.trim(),
      scientificName: form.scientificName.trim(),
      season: form.season,
      durationDays: Math.max(0, Number(form.durationDays) || 0),
      soilType: form.soilType.trim(),
      stageNotes: form.stageNotes.trim(),
      winterDiseases: form.winterDiseases.trim(),
      summerDiseases: form.summerDiseases.trim(),
      monsoonDiseases: form.monsoonDiseases.trim(),
      createdAtMillis: editing ? editing.createdAtMillis : now,
      updatedAtMillis: now,
    };
    await saveCrop(record);
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Crops"
        subtitle={`${crops.length} crop guides & seasonal disease notes`}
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
            placeholder="Search crop, scientific name, soil, or seasonal disease..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl app-surface border app-border text-sm"
          />
        </div>

        <div className="flex gap-2">
          {(['All', ...CROP_SEASONS] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSeasonFilter(s)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold border ${
                seasonFilter === s ? 'app-primary-bg border-transparent' : 'app-surface app-border'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<Leaf className="w-7 h-7" />}
          title={crops.length === 0 ? 'No Crops Added Yet' : 'No Matching Crops'}
          description="Record local crops with season, duration, soil type, and seasonal disease profiles."
          actionLabel={crops.length === 0 ? 'Add First Crop' : undefined}
          onAction={crops.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {filtered.map((c) => (
            <div key={c.id} className="rounded-[18px] app-surface border app-border p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="badge-success px-2 py-0.5 rounded text-[11px] font-bold">
                    {c.season} {c.durationDays ? `· ${c.durationDays}d` : ''}
                  </span>
                  <h3 className="text-base font-bold mt-1">{c.name}</h3>
                  {c.scientificName && (
                    <p className="text-xs italic app-text-muted">{c.scientificName}</p>
                  )}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="min-h-[40px] min-w-[40px] rounded-xl app-surface-variant flex items-center justify-center"
                    aria-label={`Edit ${c.name}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    className="min-h-[40px] min-w-[40px] rounded-xl badge-danger flex items-center justify-center"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {c.soilType && <p className="text-xs app-text-muted">Soil: {c.soilType}</p>}
              {c.stageNotes && <p className="text-xs leading-relaxed">{c.stageNotes}</p>}

              {(c.winterDiseases || c.summerDiseases || c.monsoonDiseases) && (
                <div className="rounded-xl app-surface-variant p-3 text-xs space-y-1">
                  {c.monsoonDiseases && (
                    <p>
                      <strong>Monsoon:</strong> {c.monsoonDiseases}
                    </p>
                  )}
                  {c.winterDiseases && (
                    <p>
                      <strong>Winter:</strong> {c.winterDiseases}
                    </p>
                  )}
                  {c.summerDiseases && (
                    <p>
                      <strong>Summer:</strong> {c.summerDiseases}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ModalSheet open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Crop' : 'Add Crop'}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Crop Name *</label>
              <SuggestionInput
                required
                value={form.name}
                onChange={(val) => setForm({ ...form, name: val })}
                suggestions={cropNameSuggestions}
                placeholder="e.g. Paddy, Sugarcane"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Scientific Name</label>
              <input
                type="text"
                value={form.scientificName}
                onChange={(e) => setForm({ ...form, scientificName: e.target.value })}
                placeholder="e.g. Oryza sativa"
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Primary Season</label>
              <select
                value={form.season}
                onChange={(e) => setForm({ ...form, season: e.target.value as CropSeason })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              >
                {CROP_SEASONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Duration (Days)</label>
              <input
                type="number"
                min={0}
                value={form.durationDays}
                onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Soil Type</label>
            <input
              type="text"
              value={form.soilType}
              onChange={(e) => setForm({ ...form, soilType: e.target.value })}
              placeholder="e.g. Red loamy, Black cotton"
              className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Stage Notes & Guidance</label>
            <textarea
              rows={2}
              value={form.stageNotes}
              onChange={(e) => setForm({ ...form, stageNotes: e.target.value })}
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Winter Diseases</label>
            <input
              type="text"
              value={form.winterDiseases}
              onChange={(e) => setForm({ ...form, winterDiseases: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Summer Diseases</label>
            <input
              type="text"
              value={form.summerDiseases}
              onChange={(e) => setForm({ ...form, summerDiseases: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Monsoon Diseases</label>
            <input
              type="text"
              value={form.monsoonDiseases}
              onChange={(e) => setForm({ ...form, monsoonDiseases: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm">
            {editing ? 'Update Crop' : 'Save Crop'}
          </button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Crop"
        message={`Remove "${deleteTarget?.name}" from your crop database?`}
        onConfirm={async () => {
          if (deleteTarget) await removeCrop(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
