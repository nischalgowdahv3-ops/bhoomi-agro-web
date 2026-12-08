import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit2,
  Plus,
  Printer,
  Save,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createId,
  formatDateShort,
  type CombinationTableRecord,
  type Crop,
  type PestDisease,
} from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';
import { SuggestionInput, type SuggestionOption } from '../components/ui/SuggestionInput';
import {
  SUGGESTED_AGRO_PRODUCTS,
  SUGGESTED_COMPOSITIONS,
  SUGGESTED_CROPS,
  SUGGESTED_PESTS_DISEASES,
} from '../data/agroSuggestions';

const DEFAULT_ROWS = ['Row A', 'Row B', 'Row C', 'Row D'];
const DEFAULT_COLS = Array.from({ length: 15 }, (_, i) => `Col ${i + 1}`);

function makeEmptyCells(rows: number, cols: number): string[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''));
}

export const CombinationTableScreen: React.FC = () => {
  const {
    crops,
    pests,
    products,
    shopProfile,
    combinationTables,
    saveCrop,
    savePest,
    saveCombinationTable,
    removeCombinationTable,
    navigate,
    showToast,
  } = useApp();

  const [topTab, setTopTab] = useState<'builder' | 'saved'>('builder');
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Builder state
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [selectedCrop, setSelectedCrop] = useState<{ id: string; name: string } | null>(null);
  const [selectedDisease, setSelectedDisease] = useState<string>('');
  const [newCropName, setNewCropName] = useState('');
  const [newDiseaseName, setNewDiseaseName] = useState('');

  const [rowLabels, setRowLabels] = useState<string[]>([...DEFAULT_ROWS]);
  const [columnHeaders, setColumnHeaders] = useState<string[]>([...DEFAULT_COLS]);
  const [cells, setCells] = useState<string[][]>(() => makeEmptyCells(4, 15));

  // Cell editor modal
  const [activeCell, setActiveCell] = useState<{ r: number; c: number } | null>(null);
  const [cellDraft, setCellDraft] = useState('');

  // Header rename modal
  const [renameTarget, setRenameTarget] = useState<{ kind: 'row' | 'col'; index: number } | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Saved Results filters & print
  const [savedSearch, setSavedSearch] = useState('');
  const [filterCrop, setFilterCrop] = useState('All');
  const [filterDisease, setFilterDisease] = useState('All');
  const [deleteTarget, setDeleteTarget] = useState<CombinationTableRecord | null>(null);

  const [printTable, setPrintTable] = useState<CombinationTableRecord | null>(null);
  const [printStyle, setPrintStyle] = useState<'a4' | 'thermal-58' | 'thermal-80'>('a4');
  const [includeEmptyRows, setIncludeEmptyRows] = useState(false);

  const cropInputSuggestions = useMemo<SuggestionOption[]>(
    () => SUGGESTED_CROPS.map((value) => ({ value })),
    []
  );

  const diseaseInputSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = pests.map((p) => p.name).filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_PESTS_DISEASES])).map((value) => ({ value }));
  }, [pests]);

  const cellChemicalSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const p of products) {
      opts.push({
        value: p.dosage ? `${p.tradeName} (${p.dosage})` : p.tradeName,
        label: p.tradeName,
        subtitle: [p.chemicalComposition, p.dosage].filter(Boolean).join(' · '),
        badge: 'In Shop',
      });
    }
    for (const sp of SUGGESTED_AGRO_PRODUCTS) {
      opts.push({
        value: `${sp.tradeName} (${sp.dosage})`,
        label: sp.tradeName,
        subtitle: `${sp.chemicalComposition} · ${sp.dosage}`,
        badge: sp.category,
      });
    }
    for (const comp of SUGGESTED_COMPOSITIONS) {
      opts.push({ value: comp, badge: 'Chemical' });
    }
    return opts;
  }, [products]);

  const savedSearchSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const t of combinationTables) {
      opts.push({ value: t.cropName, subtitle: t.diseaseName, badge: 'Crop' });
      opts.push({ value: t.diseaseName, subtitle: t.cropName, badge: 'Disease' });
    }
    for (const p of products) {
      opts.push({ value: p.tradeName, badge: 'Product' });
    }
    return opts;
  }, [combinationTables, products]);

  const loadTableIntoBuilder = (cropId: string, cropName: string, diseaseName: string) => {
    const existing = combinationTables.find(
      (t) =>
        t.cropName.toLowerCase() === cropName.toLowerCase() &&
        t.diseaseName.toLowerCase() === diseaseName.toLowerCase()
    );
    if (existing) {
      setEditingTableId(existing.id);
      setRowLabels([...existing.rowLabels]);
      setColumnHeaders([...existing.columnHeaders]);
      setCells(existing.cells.map((row) => [...row]));
    } else {
      setEditingTableId(null);
      setRowLabels([...DEFAULT_ROWS]);
      setColumnHeaders([...DEFAULT_COLS]);
      setCells(makeEmptyCells(DEFAULT_ROWS.length, DEFAULT_COLS.length));
    }
    setSelectedCrop({ id: cropId, name: cropName });
    setSelectedDisease(diseaseName);
    setStep(3);
  };

  const handleQuickAddCrop = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCropName.trim();
    if (!name) return;
    const now = Date.now();
    const crop: Crop = {
      id: createId('crop'),
      name,
      scientificName: '',
      season: 'Monsoon',
      durationDays: 120,
      soilType: '',
      stageNotes: '',
      winterDiseases: '',
      summerDiseases: '',
      monsoonDiseases: '',
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await saveCrop(crop);
    setNewCropName('');
    setSelectedCrop({ id: crop.id, name: crop.name });
    setStep(2);
  };

  const handleQuickAddDisease = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newDiseaseName.trim();
    if (!name || !selectedCrop) return;
    const now = Date.now();
    const pest: PestDisease = {
      id: createId('pest'),
      name,
      recordType: 'Disease',
      affectedCrops: selectedCrop.name,
      symptoms: '',
      recommendedControl: '',
      severity: 'Medium',
      imagePaths: [],
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await savePest(pest);
    setNewDiseaseName('');
    loadTableIntoBuilder(selectedCrop.id, selectedCrop.name, name);
  };

  const handleAddRow = () => {
    const nextLetter = String.fromCharCode(65 + rowLabels.length);
    setRowLabels((prev) => [...prev, `Row ${nextLetter}`]);
    setCells((prev) => [...prev, Array.from({ length: columnHeaders.length }, () => '')]);
  };

  const handleAddCol = () => {
    const nextNum = columnHeaders.length + 1;
    setColumnHeaders((prev) => [...prev, `Col ${nextNum}`]);
    setCells((prev) => prev.map((row) => [...row, '']));
  };

  const handleSaveCell = () => {
    if (!activeCell) return;
    setCells((prev) =>
      prev.map((row, rIdx) =>
        rIdx === activeCell.r
          ? row.map((val, cIdx) => (cIdx === activeCell.c ? cellDraft.trim() : val))
          : row
      )
    );
    setActiveCell(null);
  };

  const handleSaveRename = () => {
    if (!renameTarget || !renameDraft.trim()) return;
    if (renameTarget.kind === 'row') {
      setRowLabels((prev) => prev.map((v, i) => (i === renameTarget.index ? renameDraft.trim() : v)));
    } else {
      setColumnHeaders((prev) =>
        prev.map((v, i) => (i === renameTarget.index ? renameDraft.trim() : v))
      );
    }
    setRenameTarget(null);
  };

  const handleSaveTable = async () => {
    if (!selectedCrop || !selectedDisease) {
      showToast('Select both a Crop and a Disease/Pest first', 'error');
      return;
    }
    const record: CombinationTableRecord = {
      id: editingTableId || createId('ctbl'),
      cropId: selectedCrop.id,
      cropName: selectedCrop.name,
      diseaseName: selectedDisease,
      rowLabels,
      columnHeaders,
      cells,
      updatedAtMillis: Date.now(),
    };
    await saveCombinationTable(record);
    setEditingTableId(record.id);
    setTopTab('saved');
  };

  const productSuggestions = useMemo(() => {
    const q = cellDraft.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.tradeName.toLowerCase().includes(q) ||
          p.chemicalComposition.toLowerCase().includes(q) ||
          p.company.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, cellDraft]);

  // Saved Results filters
  const savedCropChips = useMemo(() => {
    const set = new Set<string>();
    combinationTables.forEach((t) => set.add(t.cropName));
    return ['All', ...Array.from(set).sort()];
  }, [combinationTables]);

  const savedDiseaseChips = useMemo(() => {
    const set = new Set<string>();
    combinationTables
      .filter((t) => filterCrop === 'All' || t.cropName === filterCrop)
      .forEach((t) => set.add(t.diseaseName));
    return ['All', ...Array.from(set).sort()];
  }, [combinationTables, filterCrop]);

  const filteredSavedTables = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return combinationTables.filter((t) => {
      if (filterCrop !== 'All' && t.cropName !== filterCrop) return false;
      if (filterDisease !== 'All' && t.diseaseName !== filterDisease) return false;
      if (!q) return true;
      const inMeta =
        t.cropName.toLowerCase().includes(q) || t.diseaseName.toLowerCase().includes(q);
      const inCells = t.cells.some((row) => row.some((c) => c.toLowerCase().includes(q)));
      return inMeta || inCells;
    });
  }, [combinationTables, filterCrop, filterDisease, savedSearch]);

  const getCompactSheetRows = (t: CombinationTableRecord, keepEmpty: boolean) => {
    // Transpose for compact single-screen sheet: index 1..15 (columns) down rows, Row A-D across columns
    const rows = t.columnHeaders.map((colHeader, colIdx) => {
      const values = t.rowLabels.map((_, rowIdx) => t.cells[rowIdx]?.[colIdx] || '');
      const hasAny = values.some((v) => v.trim().length > 0);
      return { index: colIdx + 1, colHeader, values, hasAny };
    });
    if (keepEmpty) return rows;
    const nonEmpty = rows.filter((r) => r.hasAny);
    return nonEmpty.length > 0 ? nonEmpty : rows.slice(0, 5);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Combination Table"
        subtitle="Crop & disease spray chart builder"
        onBack={() => navigate('home')}
      />

      {/* Two Top Tabs: Select Crop | Saved Results */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl app-surface-variant border app-border">
        <button
          type="button"
          onClick={() => setTopTab('builder')}
          className={`min-h-[44px] rounded-xl text-sm font-bold ${
            topTab === 'builder' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          Select Crop
        </button>
        <button
          type="button"
          onClick={() => setTopTab('saved')}
          className={`min-h-[44px] rounded-xl text-sm font-bold ${
            topTab === 'saved' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          Saved Results ({combinationTables.length})
        </button>
      </div>

      {/* BUILDER FLOW (Steps 1-3) */}
      {topTab === 'builder' && (
        <div className="space-y-4">
          {/* Step Indicator */}
          <div className="flex items-center gap-2 text-xs font-semibold">
            {[
              { s: 1 as const, label: '1. Crop' },
              { s: 2 as const, label: '2. Disease' },
              { s: 3 as const, label: '3. Grid' },
            ].map((item) => (
              <button
                key={item.s}
                type="button"
                disabled={(item.s === 2 && !selectedCrop) || (item.s === 3 && (!selectedCrop || !selectedDisease))}
                onClick={() => setStep(item.s)}
                className={`flex-1 min-h-[38px] rounded-xl border transition disabled:opacity-40 ${
                  step === item.s
                    ? 'app-primary-bg border-transparent'
                    : 'app-surface app-border'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* STEP 1: Select or Add Crop */}
          {step === 1 && (
            <section className="rounded-[20px] app-surface border app-border p-4 space-y-4">
              <div>
                <h2 className="text-base font-bold">Step 1: Select or Add Crop</h2>
                <p className="text-xs app-text-muted mt-0.5">
                  Choose an existing crop or add a new crop directly below.
                </p>
              </div>

              <form onSubmit={handleQuickAddCrop} className="flex gap-2">
                <SuggestionInput
                  className="flex-1"
                  value={newCropName}
                  onChange={setNewCropName}
                  suggestions={cropInputSuggestions}
                  placeholder="Add new crop (e.g. Paddy, Sugarcane, Tomato)..."
                />
                <button
                  type="submit"
                  className="min-h-[46px] px-4 rounded-xl app-primary-bg text-sm font-bold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </form>

              {crops.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {crops.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCrop({ id: c.id, name: c.name });
                        setStep(2);
                      }}
                      className={`min-h-[54px] p-3 rounded-2xl border text-left transition ${
                        selectedCrop?.id === c.id
                          ? 'app-primary-bg border-transparent'
                          : 'app-surface-variant app-border'
                      }`}
                    >
                      <p className="text-sm font-bold truncate">{c.name}</p>
                      <p className="text-[11px] opacity-80 truncate">{c.season}</p>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs app-text-muted text-center py-3">
                  No crops saved yet. Add your first crop above to continue.
                </p>
              )}
            </section>
          )}

          {/* STEP 2: Select or Add Disease/Pest */}
          {step === 2 && selectedCrop && (
            <section className="rounded-[20px] app-surface border app-border p-4 space-y-4">
              <div>
                <p className="text-xs font-semibold app-primary-text">Crop: {selectedCrop.name}</p>
                <h2 className="text-base font-bold mt-0.5">Step 2: Select or Add Disease / Pest</h2>
              </div>

              <form onSubmit={handleQuickAddDisease} className="flex gap-2">
                <SuggestionInput
                  className="flex-1"
                  value={newDiseaseName}
                  onChange={setNewDiseaseName}
                  suggestions={diseaseInputSuggestions}
                  placeholder="Enter disease or pest (e.g. Blast, Stem Borer, Wilt)..."
                />
                <button
                  type="submit"
                  className="min-h-[46px] px-4 rounded-xl app-primary-bg text-sm font-bold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4" /> Use
                </button>
              </form>

              {pests.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {pests.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => loadTableIntoBuilder(selectedCrop.id, selectedCrop.name, p.name)}
                      className="min-h-[54px] p-3 rounded-2xl app-surface-variant border app-border text-left"
                    >
                      <p className="text-sm font-bold truncate">{p.name}</p>
                      <p className="text-[11px] app-text-muted truncate">{p.recordType}</p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* STEP 3: Interactive Excel-Style Editable Grid */}
          {step === 3 && selectedCrop && selectedDisease && (
            <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs app-text-muted">
                    {selectedCrop.name} · {selectedDisease}
                  </p>
                  <h2 className="text-base font-bold">Step 3: Edit Combination Grid</h2>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="min-h-[38px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold"
                  >
                    + Row
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCol}
                    className="min-h-[38px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold"
                  >
                    + Col
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveTable}
                    className="min-h-[38px] px-3.5 rounded-xl app-primary-bg text-xs font-bold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" /> Save
                  </button>
                </div>
              </div>

              <p className="text-[11px] app-text-muted">
                Tap any header to rename. Tap any cell to enter or pick a shop product.
              </p>

              <div className="overflow-x-auto rounded-xl border app-border">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="app-surface-variant">
                      <th className="p-2 border-b border-r app-border text-left font-bold min-w-[76px] sticky left-0 app-surface-variant z-10">
                        Row / Col
                      </th>
                      {columnHeaders.map((col, cIdx) => (
                        <th key={cIdx} className="p-0 border-b border-r app-border min-w-[96px]">
                          <button
                            type="button"
                            onClick={() => {
                              setRenameTarget({ kind: 'col', index: cIdx });
                              setRenameDraft(col);
                            }}
                            className="w-full p-2 font-bold text-center hover:opacity-75 truncate"
                          >
                            {col}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rowLabels.map((rowLabel, rIdx) => (
                      <tr key={rIdx}>
                        <td className="p-0 border-b border-r app-border sticky left-0 app-surface-variant z-10">
                          <button
                            type="button"
                            onClick={() => {
                              setRenameTarget({ kind: 'row', index: rIdx });
                              setRenameDraft(rowLabel);
                            }}
                            className="w-full p-2 font-bold text-left hover:opacity-75 truncate"
                          >
                            {rowLabel}
                          </button>
                        </td>
                        {columnHeaders.map((_, cIdx) => {
                          const val = cells[rIdx]?.[cIdx] || '';
                          return (
                            <td key={cIdx} className="p-0 border-b border-r app-border">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveCell({ r: rIdx, c: cIdx });
                                  setCellDraft(val);
                                }}
                                className={`w-full min-h-[42px] px-2 py-1.5 text-left transition ${
                                  val ? 'font-medium' : 'app-text-muted opacity-50'
                                }`}
                              >
                                <span className="line-clamp-2">{val || '+'}</span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                onClick={handleSaveTable}
                className="w-full min-h-[48px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>Save Combination Table</span>
              </button>
            </section>
          )}
        </div>
      )}

      {/* STEP 4: SAVED RESULTS COMPACT SHEET */}
      {topTab === 'saved' && (
        <div className="space-y-4">
          <div className="space-y-2.5">
            <SuggestionInput
              value={savedSearch}
              onChange={setSavedSearch}
              suggestions={savedSearchSuggestions}
              showOnFocusEmpty={false}
              clearable
              leftIcon={<Search className="w-4 h-4 app-text-muted" />}
              placeholder="Search saved crop, disease, or chemical..."
              inputClassName="w-full min-h-[46px] pr-4 rounded-2xl app-surface border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />

            {savedCropChips.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {savedCropChips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setFilterCrop(c);
                      setFilterDisease('All');
                    }}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border ${
                      filterCrop === c ? 'app-primary-bg border-transparent' : 'app-surface app-border'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {savedDiseaseChips.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {savedDiseaseChips.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFilterDisease(d)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border ${
                      filterDisease === d
                        ? 'app-primary-bg border-transparent'
                        : 'app-surface-variant app-border'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredSavedTables.length === 0 ? (
            <EmptyStateCard
              icon={<Table2 className="w-7 h-7" />}
              title="No Saved Combination Tables"
              description="Build a crop & disease combination grid in the Select Crop tab to view and print compact spray sheets here."
              actionLabel="Build New Table"
              onAction={() => {
                setTopTab('builder');
                setStep(1);
              }}
            />
          ) : (
            <div className="space-y-4">
              {filteredSavedTables.map((t) => {
                const compactRows = getCompactSheetRows(t, false);
                return (
                  <div
                    key={t.id}
                    className="rounded-[20px] app-surface border app-border p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-extrabold truncate">
                          {t.cropName} — {t.diseaseName}
                        </h3>
                        <p className="text-[11px] app-text-muted">
                          Updated {formatDateShort(t.updatedAtMillis)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPrintTable(t);
                            setPrintStyle('a4');
                            setIncludeEmptyRows(false);
                          }}
                          className="min-h-[38px] px-3 rounded-xl app-primary-bg text-xs font-bold flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadTableIntoBuilder(t.cropId, t.cropName, t.diseaseName);
                            setTopTab('builder');
                          }}
                          className="min-h-[38px] min-w-[38px] rounded-xl app-surface-variant flex items-center justify-center"
                          aria-label="Edit table"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          className="min-h-[38px] min-w-[38px] rounded-xl badge-danger flex items-center justify-center"
                          aria-label="Delete table"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Single compact sheet fitting on screen without horizontal dragging */}
                    <div className="rounded-xl border app-border overflow-hidden">
                      <table className="w-full table-fixed border-collapse text-[11px]">
                        <thead>
                          <tr className="app-surface-variant">
                            <th className="w-7 py-1.5 px-1 border-b border-r app-border text-center font-mono-num font-bold">
                              #
                            </th>
                            {t.rowLabels.map((rl, idx) => (
                              <th
                                key={idx}
                                className="py-1.5 px-1.5 border-b border-r last:border-r-0 app-border text-left font-bold truncate"
                              >
                                {rl}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {compactRows.map((row) => (
                            <tr key={row.index}>
                              <td className="py-1.5 px-1 border-b border-r app-border text-center font-mono-num font-semibold app-text-muted">
                                {row.index}
                              </td>
                              {row.values.map((val, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="py-1.5 px-1.5 border-b border-r last:border-r-0 app-border break-words align-top leading-tight"
                                >
                                  {val || '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Cell Editor Modal */}
      <ModalSheet
        open={!!activeCell}
        onClose={() => setActiveCell(null)}
        title={
          activeCell
            ? `${rowLabels[activeCell.r]} · ${columnHeaders[activeCell.c]}`
            : 'Edit Cell'
        }
        subtitle="Enter chemical/product or pick from shop inventory"
      >
        <div className="space-y-3">
          <SuggestionInput
            autoFocus
            multiSeparator="+"
            value={cellDraft}
            onChange={setCellDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveCell();
            }}
            suggestions={cellChemicalSuggestions}
            placeholder="Type product or chemical & dosage..."
            inputClassName="w-full min-h-[48px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
          />

          {productSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold app-text-muted">Shop Product Suggestions</p>
              <div className="flex flex-wrap gap-1.5">
                {productSuggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setCellDraft(p.dosage ? `${p.tradeName} (${p.dosage})` : p.tradeName)
                    }
                    className="px-2.5 py-1.5 rounded-xl app-surface-variant border app-border text-xs font-semibold"
                  >
                    {p.tradeName}
                    {p.dosage ? ` · ${p.dosage}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setCellDraft('');
              }}
              className="min-h-[46px] px-4 rounded-xl app-surface-variant border app-border text-sm font-semibold"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleSaveCell}
              className="flex-1 min-h-[46px] rounded-xl app-primary-bg text-sm font-bold"
            >
              Save Cell
            </button>
          </div>
        </div>
      </ModalSheet>

      {/* Header Rename Modal */}
      <ModalSheet
        open={!!renameTarget}
        onClose={() => setRenameTarget(null)}
        title={renameTarget?.kind === 'row' ? 'Rename Row Header' : 'Rename Column Header'}
        maxWidth="max-w-sm"
      >
        <div className="space-y-3">
          <input
            type="text"
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveRename();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
          />
          <button
            type="button"
            onClick={handleSaveRename}
            className="w-full min-h-[46px] rounded-xl app-primary-bg text-sm font-bold"
          >
            Apply Name
          </button>
        </div>
      </ModalSheet>

      {/* Print Preview Dialog (A4 Sheet + Thermal 58mm / 80mm) */}
      <ModalSheet
        open={!!printTable}
        onClose={() => setPrintTable(null)}
        title="Print Combination Sheet"
        subtitle={printTable ? `${printTable.cropName} — ${printTable.diseaseName}` : ''}
        maxWidth="max-w-xl"
      >
        {printTable && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'a4', label: 'A4 Sheet' },
                  { id: 'thermal-80', label: 'Thermal 80mm' },
                  { id: 'thermal-58', label: 'Thermal 58mm' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPrintStyle(opt.id)}
                  className={`min-h-[42px] rounded-xl text-xs font-bold border ${
                    printStyle === opt.id
                      ? 'app-primary-bg border-transparent'
                      : 'app-surface-variant app-border'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={includeEmptyRows}
                onChange={(e) => setIncludeEmptyRows(e.target.checked)}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Include empty rows (all 1–{printTable.columnHeaders.length})</span>
            </label>

            <div
              id="bhoomi-print-area"
              className={`${
                printStyle === 'a4'
                  ? 'a4-sheet'
                  : printStyle === 'thermal-80'
                  ? 'thermal-80 max-w-[320px] mx-auto'
                  : 'thermal-58 max-w-[230px] mx-auto'
              } rounded-2xl bg-white text-slate-900 border border-slate-300 p-4 space-y-2`}
            >
              <div className="text-center border-b border-slate-300 pb-2">
                <p className="font-extrabold text-sm">{shopProfile.shopName}</p>
                {shopProfile.shopPhone && <p className="text-[11px]">Ph: {shopProfile.shopPhone}</p>}
                <p className="font-bold text-xs mt-1">
                  {printTable.cropName} — {printTable.diseaseName}
                </p>
              </div>
              <table className="w-full table-fixed border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="w-6 p-1 border border-slate-300 text-center">#</th>
                    {printTable.rowLabels.map((rl, idx) => (
                      <th key={idx} className="p-1 border border-slate-300 text-left font-bold">
                        {rl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {getCompactSheetRows(printTable, includeEmptyRows).map((row) => (
                    <tr key={row.index}>
                      <td className="p-1 border border-slate-300 text-center font-mono-num">
                        {row.index}
                      </td>
                      {row.values.map((val, cIdx) => (
                        <td key={cIdx} className="p-1 border border-slate-300 break-words">
                          {val || ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="w-full min-h-[48px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Combination Table"
        message={`Delete saved sheet for ${deleteTarget?.cropName} — ${deleteTarget?.diseaseName}?`}
        onConfirm={async () => {
          if (deleteTarget) await removeCombinationTable(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
