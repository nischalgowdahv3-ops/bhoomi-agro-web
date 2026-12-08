import React, { useMemo, useState } from 'react';
import { Edit2, FlaskConical, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  AUTOCOMPLETE_COMPOSITIONS,
  AUTOCOMPLETE_DOSAGES,
  createId,
  type ChemicalCombination,
} from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';

const emptyMix = () => ({
  productNames: '',
  chemicalComposition: '',
  targetPestOrDisease: '',
  dosagePerLitre: '',
  dosagePerAcre: '',
  notes: '',
});

export const ChemicalMixesScreen: React.FC = () => {
  const { combinations, saveCombination, removeCombination, navigate } = useApp();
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

      <div className="relative">
        <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product mix, chemical, or target pest..."
          className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl app-surface border app-border text-sm"
        />
      </div>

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
            <label className="block text-xs font-semibold app-text-muted mb-1">Product Names *</label>
            <input
              type="text"
              required
              value={form.productNames}
              onChange={(e) => setForm({ ...form, productNames: e.target.value })}
              placeholder="e.g. Amistar Top + Sticker"
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Chemical Composition</label>
            <input
              type="text"
              list="mix-comp-list"
              value={form.chemicalComposition}
              onChange={(e) => setForm({ ...form, chemicalComposition: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
            <datalist id="mix-comp-list">
              {AUTOCOMPLETE_COMPOSITIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Target Pest / Disease</label>
            <input
              type="text"
              value={form.targetPestOrDisease}
              onChange={(e) => setForm({ ...form, targetPestOrDisease: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Dosage / Litre</label>
              <input
                type="text"
                list="mix-dosage-list"
                value={form.dosagePerLitre}
                onChange={(e) => setForm({ ...form, dosagePerLitre: e.target.value })}
                placeholder="e.g. 1 ml/L"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
              <datalist id="mix-dosage-list">
                {AUTOCOMPLETE_DOSAGES.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Dosage / Acre</label>
              <input
                type="text"
                value={form.dosagePerAcre}
                onChange={(e) => setForm({ ...form, dosagePerAcre: e.target.value })}
                placeholder="e.g. 200 ml/acre"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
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
