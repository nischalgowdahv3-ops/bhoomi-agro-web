import React, { useMemo, useState } from 'react';
import { Edit2, FlaskConical, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createId,
  type ChemicalCombination,
} from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';
import { SuggestionInput, type SuggestionOption } from '../components/ui/SuggestionInput';
import {
  SUGGESTED_AGRO_PRODUCTS,
  SUGGESTED_COMPOSITIONS,
  SUGGESTED_DOSAGES_ACRE,
  SUGGESTED_DOSAGES_LITRE,
  SUGGESTED_PESTS_DISEASES,
} from '../data/agroSuggestions';

const emptyMix = () => ({
  productNames: '',
  chemicalComposition: '',
  targetPestOrDisease: '',
  dosagePerLitre: '',
  dosagePerAcre: '',
  notes: '',
});

export const ChemicalMixesScreen: React.FC = () => {
  const { combinations, products, pests, saveCombination, removeCombination, navigate } = useApp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ChemicalCombination | null>(null);
  const [form, setForm] = useState(emptyMix());
  const [deleteTarget, setDeleteTarget] = useState<ChemicalCombination | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return combinations;
    return combinations.filter(
      (c) =>
        c.productNames.toLowerCase().includes(q) ||
        c.chemicalComposition.toLowerCase().includes(q) ||
        c.targetPestOrDisease.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
    );
  }, [combinations, search]);

  const mixSearchSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const c of combinations) {
      opts.push({
        value: c.productNames,
        subtitle: [c.chemicalComposition, c.targetPestOrDisease].filter(Boolean).join(' · '),
        badge: 'Saved Mix',
      });
    }
    for (const p of products) {
      opts.push({ value: p.tradeName, subtitle: p.chemicalComposition, badge: 'Product' });
    }
    for (const comp of SUGGESTED_COMPOSITIONS) {
      opts.push({ value: comp, badge: 'Chemical' });
    }
    for (const pest of SUGGESTED_PESTS_DISEASES) {
      opts.push({ value: pest, badge: 'Pest/Disease' });
    }
    return opts;
  }, [combinations, products]);

  const productNameSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const p of products) {
      opts.push({
        value: p.tradeName,
        subtitle: [p.chemicalComposition, p.dosage].filter(Boolean).join(' · '),
        badge: 'In Shop',
        meta: { composition: p.chemicalComposition, dosage: p.dosage },
      });
    }
    for (const sp of SUGGESTED_AGRO_PRODUCTS) {
      opts.push({
        value: sp.tradeName,
        subtitle: `${sp.chemicalComposition} · ${sp.dosage}`,
        badge: sp.category,
        meta: { composition: sp.chemicalComposition, dosage: sp.dosage },
      });
    }
    return opts;
  }, [products]);

  const compositionSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = [
      ...products.map((p) => p.chemicalComposition),
      ...combinations.map((c) => c.chemicalComposition),
    ].filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_COMPOSITIONS])).map((value) => ({ value }));
  }, [products, combinations]);

  const targetSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = [
      ...pests.map((p) => p.name),
      ...combinations.map((c) => c.targetPestOrDisease),
    ].filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_PESTS_DISEASES])).map((value) => ({ value }));
  }, [pests, combinations]);

  const dosageLitreSuggestions = useMemo<SuggestionOption[]>(
    () => SUGGESTED_DOSAGES_LITRE.map((value) => ({ value })),
    []
  );
  const dosageAcreSuggestions = useMemo<SuggestionOption[]>(
    () => SUGGESTED_DOSAGES_ACRE.map((value) => ({ value })),
    []
  );

  const openAdd = () => {
    setEditing(null);
    setForm(emptyMix());
    setModalOpen(true);
  };

  const openEdit = (c: ChemicalCombination) => {
    setEditing(c);
    setForm({
      productNames: c.productNames,
      chemicalComposition: c.chemicalComposition,
      targetPestOrDisease: c.targetPestOrDisease,
      dosagePerLitre: c.dosagePerLitre,
      dosagePerAcre: c.dosagePerAcre,
      notes: c.notes,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.productNames.trim()) return;
    const now = Date.now();
    const record: ChemicalCombination = {
      id: editing ? editing.id : createId('mix'),
      productNames: form.productNames.trim(),
      chemicalComposition: form.chemicalComposition.trim(),
      targetPestOrDisease: form.targetPestOrDisease.trim(),
      dosagePerLitre: form.dosagePerLitre.trim(),
      dosagePerAcre: form.dosagePerAcre.trim(),
      notes: form.notes.trim(),
      createdAtMillis: editing ? editing.createdAtMillis : now,
      updatedAtMillis: now,
    };
    await saveCombination(record);
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Chemical Mixes"
        subtitle={`${combinations.length} saved dosage formulations`}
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

      <SuggestionInput
        value={search}
        onChange={setSearch}
        suggestions={mixSearchSuggestions}
        showOnFocusEmpty={false}
        clearable
        leftIcon={<Search className="w-4 h-4 app-text-muted" />}
        placeholder="Search product mix, chemical, or target pest..."
        inputClassName="w-full min-h-[46px] pr-4 rounded-2xl app-surface border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
      />

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<FlaskConical className="w-7 h-7" />}
          title={combinations.length === 0 ? 'No Chemical Mixes Yet' : 'No Matching Mixes'}
          description="Save proven tank-mix combinations with exact dosage per litre and per acre."
          actionLabel={combinations.length === 0 ? 'Add Chemical Mix' : undefined}
          onAction={combinations.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {filtered.map((m) => (
            <div key={m.id} className="rounded-[18px] app-surface border app-border p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold">{m.productNames}</h3>
                  {m.chemicalComposition && (
                    <p className="text-xs app-text-muted mt-0.5">{m.chemicalComposition}</p>
                  )}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(m)}
                    className="min-h-[40px] min-w-[40px] rounded-xl app-surface-variant flex items-center justify-center"
                    aria-label="Edit mix"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(m)}
                    className="min-h-[40px] min-w-[40px] rounded-xl badge-danger flex items-center justify-center"
                    aria-label="Delete mix"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {m.targetPestOrDisease && (
                <p className="text-xs">
                  <strong>Target:</strong> {m.targetPestOrDisease}
                </p>
              )}

              <div className="flex flex-wrap gap-2 text-xs font-mono-num">
                {m.dosagePerLitre && (
                  <span className="badge-success px-2.5 py-1 rounded-lg font-bold">
                    {m.dosagePerLitre}
                  </span>
                )}
                {m.dosagePerAcre && (
                  <span className="badge-info px-2.5 py-1 rounded-lg font-bold">
                    {m.dosagePerAcre}
                  </span>
                )}
              </div>

              {m.notes && <p className="text-xs app-text-muted leading-relaxed">{m.notes}</p>}
            </div>
          ))}
        </div>
      )}

      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Chemical Mix' : 'Add Chemical Mix'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">
              Product Names * <span className="font-normal opacity-75">(use + to combine multiple)</span>
            </label>
            <SuggestionInput
              required
              multiSeparator="+"
              value={form.productNames}
              onChange={(val) => setForm({ ...form, productNames: val })}
              onSelectOption={(opt) => {
                const meta = opt.meta as { composition?: string; dosage?: string } | undefined;
                if (meta?.composition) {
                  setForm((prev) => {
                    const existing = prev.chemicalComposition.trim();
                    const nextComp = !existing
                      ? meta.composition!
                      : existing.toLowerCase().includes(meta.composition!.toLowerCase())
                      ? existing
                      : `${existing} + ${meta.composition}`;
                    return {
                      ...prev,
                      chemicalComposition: nextComp,
                      dosagePerLitre: prev.dosagePerLitre.trim() || meta.dosage || '',
                    };
                  });
                }
              }}
              suggestions={productNameSuggestions}
              placeholder="e.g. Amistar Top + Sticker"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Chemical Composition</label>
            <SuggestionInput
              multiSeparator="+"
              value={form.chemicalComposition}
              onChange={(val) => setForm({ ...form, chemicalComposition: val })}
              suggestions={compositionSuggestions}
              placeholder="e.g. Azoxystrobin + Tebuconazole"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Target Pest / Disease</label>
            <SuggestionInput
              multiSeparator=","
              value={form.targetPestOrDisease}
              onChange={(val) => setForm({ ...form, targetPestOrDisease: val })}
              suggestions={targetSuggestions}
              placeholder="e.g. Leaf Blast, Thrips, Powdery Mildew"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Dosage / Litre</label>
              <SuggestionInput
                value={form.dosagePerLitre}
                onChange={(val) => setForm({ ...form, dosagePerLitre: val })}
                suggestions={dosageLitreSuggestions}
                placeholder="e.g. 1 ml/L"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Dosage / Acre</label>
              <SuggestionInput
                value={form.dosagePerAcre}
                onChange={(val) => setForm({ ...form, dosagePerAcre: val })}
                suggestions={dosageAcreSuggestions}
                placeholder="e.g. 200 ml/acre"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm">
            {editing ? 'Update Chemical Mix' : 'Save Chemical Mix'}
          </button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Chemical Mix"
        message={`Delete "${deleteTarget?.productNames}"?`}
        onConfirm={async () => {
          if (deleteTarget) await removeCombination(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
