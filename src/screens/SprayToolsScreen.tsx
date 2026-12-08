import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Plus,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createId,
  formatCurrency,
  formatDateInput,
  formatDateShort,
  type SprayScheduleRecord,
} from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';
import { SuggestionInput, type SuggestionOption } from '../components/ui/SuggestionInput';
import {
  SUGGESTED_AGRO_PRODUCTS,
  SUGGESTED_COMPOSITIONS,
  SUGGESTED_CROPS,
  SUGGESTED_PESTS_DISEASES,
} from '../data/agroSuggestions';

interface MixItem {
  id: string;
  label: string;
  composition: string;
  category?: string;
}

interface CompatibilityResult {
  status: 'COMPATIBLE' | 'CAUTION' | 'INCOMPATIBLE';
  title: string;
  reasons: string[];
}

function evaluateTankMix(items: MixItem[]): CompatibilityResult {
  if (items.length < 2) {
    return {
      status: 'COMPATIBLE',
      title: 'Select 2 or more products to check',
      reasons: [],
    };
  }

  const hay = (m: MixItem) => `${m.label} ${m.composition} ${m.category || ''}`.toLowerCase();
  const hasCopper = items.some((m) => /\b(copper|oxychloride|bordeaux|cuprous)\b/.test(hay(m)));
  const hasOP = items.some((m) =>
    /\b(chlorpyrifos|profenofos|quinalphos|dimethoate|monocrotophos|acephate|malathion|triazophos|phosalone|organophosphate)\b/.test(
      hay(m)
    )
  );
  const hasSulfur = items.some((m) => /\b(sulphur|sulfur)\b/.test(hay(m)));
  const hasOil = items.some((m) => /\b(oil|neem|azadirachtin|horticultural)\b/.test(hay(m)));
  const hasCalcium = items.some((m) => /\b(calcium|ca\b|calnit)\b/.test(hay(m)));
  const hasSulfateOrPhosphate = items.some((m) =>
    /\b(sulphate|sulfate|phosphate|00:52:34|12:61:00|19:19:19|map|dap|ssp|magnesium|zinc)\b/.test(
      hay(m)
    )
  );
  const hasBio = items.some((m) =>
    /\b(trichoderma|pseudomonas|beauveria|bacillus|verticillium|metarhizium|bio)\b/.test(hay(m))
  );
  const hasChemFungicide = items.some(
    (m) =>
      !/\b(trichoderma|pseudomonas|beauveria|bacillus|bio|organic)\b/.test(hay(m)) &&
      (m.category === 'Fungicides' ||
        m.category === 'Bactericides' ||
        /\b(mancozeb|carbendazim|azoxystrobin|tebuconazole|propiconazole|hexaconazole|copper|streptocycline|captan|chlorothalonil)\b/.test(
          hay(m)
        ))
  );
  const hasHerbicide = items.some(
    (m) =>
      m.category === 'Herbicides' ||
      /\b(glyphosate|paraquat|pendimethalin|2,4-d|atrazine|pretilachlor|imazethapyr|herbicide|weedicide)\b/.test(
        hay(m)
      )
  );
  const hasInsecticideOrFungicide = items.some(
    (m) =>
      m.category === 'Insecticides' ||
      m.category === 'Fungicides' ||
      /\b(imidacloprid|chlorantraniliprole|thiamethoxam|emamectin|lambda|fipronil|acetamiprid|spinosad|mancozeb|carbendazim|azoxystrobin)\b/.test(
        hay(m)
      )
  );
  const hasEc = items.some((m) => /\bec\b/.test(hay(m)));
  const hasWp = items.some((m) => /\b(wp|wdg|wg|sp)\b/.test(hay(m)));

  const incompatibleReasons: string[] = [];
  const cautionReasons: string[] = [];

  if (hasCopper && hasOP) {
    incompatibleReasons.push(
      'Copper + Organophosphate: Alkaline copper rapidly hydrolyzes organophosphates and can cause severe crop phytotoxicity.'
    );
  }
  if (hasSulfur && hasOil) {
    incompatibleReasons.push(
      'Sulfur + Oils / Neem Oil: Mixing sulphur with oil-based sprays causes leaf scorching and burning.'
    );
  }
  if (hasCalcium && hasSulfateOrPhosphate) {
    incompatibleReasons.push(
      'Calcium + Sulfates / Phosphates: Forms insoluble gypsum/calcium-phosphate precipitate that clogs sprayer nozzles.'
    );
  }
  if (hasBio && hasChemFungicide) {
    incompatibleReasons.push(
      'Bio-fungicides / Bio-agents + Chemical Fungicides: Chemical fungicides kill beneficial microbes (Trichoderma/Pseudomonas/Beauveria).'
    );
  }
  if (hasHerbicide && hasInsecticideOrFungicide) {
    incompatibleReasons.push(
      'Herbicides + Insecticides / Fungicides: High risk of antagonism, reduced weed control, or crop injury — spray herbicides separately.'
    );
  }

  if (incompatibleReasons.length > 0) {
    return {
      status: 'INCOMPATIBLE',
      title: 'Incompatible (Do Not Mix)',
      reasons: incompatibleReasons,
    };
  }

  if (items.length >= 3) {
    cautionReasons.push(
      '3 or more chemicals in one tank increases settling and phytotoxicity risk — perform a small Jar Test first.'
    );
  }
  if (hasEc && hasWp) {
    cautionReasons.push(
      'Mixing WP/WDG powders with EC liquids requires strict W-A-L-E-S mixing order (powders first, EC last) and a Jar Test.'
    );
  }

  if (cautionReasons.length > 0) {
    return {
      status: 'CAUTION',
      title: 'Caution (Perform Jar Test)',
      reasons: cautionReasons,
    };
  }

  return {
    status: 'COMPATIBLE',
    title: 'Likely Compatible',
    reasons: [
      'No major chemical incompatibility detected among the selected products.',
      'Still follow W-A-L-E-S order: Wettable powders/WDG → Agitate → Liquids/SC → Emulsifiable concentrates (EC) → Surfactants/Stickers.',
    ],
  };
}

export const SprayToolsScreen: React.FC = () => {
  const {
    products,
    customers,
    crops,
    pests,
    spraySchedules,
    saveSpraySchedule,
    removeSpraySchedule,
    navigate,
    showToast,
  } = useApp();

  const mixChemSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const p of products) {
      opts.push({
        value: p.chemicalComposition ? `${p.tradeName} (${p.chemicalComposition})` : p.tradeName,
        label: p.tradeName,
        subtitle: p.chemicalComposition || p.category,
        badge: 'In Shop',
      });
    }
    for (const sp of SUGGESTED_AGRO_PRODUCTS) {
      opts.push({
        value: `${sp.tradeName} (${sp.chemicalComposition})`,
        label: sp.tradeName,
        subtitle: sp.chemicalComposition,
        badge: sp.category,
      });
    }
    for (const comp of SUGGESTED_COMPOSITIONS) {
      opts.push({ value: comp, badge: 'Chemical' });
    }
    return opts;
  }, [products]);

  const cropSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = crops.map((c) => c.name).filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_CROPS])).map((value) => ({ value }));
  }, [crops]);

  const pestSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = pests.map((p) => p.name).filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_PESTS_DISEASES])).map((value) => ({ value }));
  }, [pests]);

  const scheduleProductSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const p of products) {
      opts.push({
        value: p.dosage ? `${p.tradeName} ${p.dosage}` : p.tradeName,
        label: p.tradeName,
        subtitle: [p.chemicalComposition, p.dosage].filter(Boolean).join(' · '),
        badge: 'In Shop',
      });
    }
    for (const sp of SUGGESTED_AGRO_PRODUCTS) {
      opts.push({
        value: `${sp.tradeName} ${sp.dosage}`,
        label: sp.tradeName,
        subtitle: `${sp.chemicalComposition} · ${sp.dosage}`,
        badge: sp.category,
      });
    }
    return opts;
  }, [products]);

  const [tab, setTab] = useState<'calc' | 'mix' | 'schedule'>('calc');

  // TAB 1: Dosage Calculator
  const [areaValue, setAreaValue] = useState('1');
  const [areaUnit, setAreaUnit] = useState<'acres' | 'guntas'>('acres');
  const [waterPerAcre, setWaterPerAcre] = useState('200');
  const [tankCapacity, setTankCapacity] = useState('16');
  const [calcProductId, setCalcProductId] = useState('');
  const [dosageRate, setDosageRate] = useState('2');
  const [dosageUnit, setDosageUnit] = useState<'ml/L' | 'g/L' | 'ml/acre' | 'g/acre'>('ml/L');
  const [packSize, setPackSize] = useState('250');
  const [packPrice, setPackPrice] = useState('450');

  const handlePickCalcProduct = (prodId: string) => {
    setCalcProductId(prodId);
    const p = products.find((x) => x.id === prodId);
    if (!p) return;
    if (p.sellingPrice > 0) setPackPrice(String(p.sellingPrice));
    const m = p.dosage.match(/([\d.]+)\s*(ml|g)\s*\/\s*(l|litre|acre)/i);
    if (m) {
      setDosageRate(m[1]);
      const massVol = m[2].toLowerCase() === 'g' ? 'g' : 'ml';
      const denom = m[3].toLowerCase().startsWith('a') ? 'acre' : 'L';
      setDosageUnit(`${massVol}/${denom}` as 'ml/L' | 'g/L' | 'ml/acre' | 'g/acre');
    }
  };

  const calcOutput = useMemo(() => {
    const rawArea = Math.max(0, Number(areaValue) || 0);
    const acres = areaUnit === 'guntas' ? rawArea / 40 : rawArea;
    const wpa = Math.max(1, Number(waterPerAcre) || 200);
    const tankCap = Math.max(1, Number(tankCapacity) || 16);
    const rate = Math.max(0, Number(dosageRate) || 0);
    const pSize = Math.max(1, Number(packSize) || 250);
    const pPrice = Math.max(0, Number(packPrice) || 0);

    const totalWater = acres * wpa;
    const tanksNeeded = totalWater / tankCap;
    const isSolid = dosageUnit.startsWith('g');
    const unitLabel = isSolid ? 'g' : 'ml';

    const totalChemical =
      dosageUnit.endsWith('/L') ? rate * totalWater : rate * acres;
    const dosePerTank = tanksNeeded > 0 ? totalChemical / tanksNeeded : 0;
    const packsNeeded = totalChemical > 0 ? Math.ceil(totalChemical / pSize) : 0;
    const estCost = packsNeeded * pPrice;

    return {
      acres,
      totalWater,
      tanksNeeded,
      dosePerTank,
      totalChemical,
      unitLabel,
      packsNeeded,
      estCost,
    };
  }, [areaValue, areaUnit, waterPerAcre, tankCapacity, dosageRate, dosageUnit, packSize, packPrice]);

  // TAB 2: Tank-Mix Compatibility Checker
  const [mixItems, setMixItems] = useState<MixItem[]>([]);
  const [customChem, setCustomChem] = useState('');

  const addShopProductToMix = (prodId: string) => {
    const p = products.find((x) => x.id === prodId);
    if (!p) return;
    if (mixItems.some((m) => m.id === p.id)) return;
    setMixItems((prev) => [
      ...prev,
      {
        id: p.id,
        label: p.tradeName,
        composition: p.chemicalComposition || p.tradeName,
        category: p.category,
      },
    ]);
  };

  const addCustomChemToMix = (e: React.FormEvent) => {
    e.preventDefault();
    const val = customChem.trim();
    if (!val) return;
    setMixItems((prev) => [...prev, { id: createId('mix'), label: val, composition: val }]);
    setCustomChem('');
  };

  const mixEvaluation = useMemo(() => evaluateTankMix(mixItems), [mixItems]);

  // TAB 3: Spray Schedules & PHI Reminders
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [deleteSchedTarget, setDeleteSchedTarget] = useState<SprayScheduleRecord | null>(null);
  const [schedForm, setSchedForm] = useState({
    farmerName: '',
    farmerPhone: '',
    cropName: '',
    diseaseOrPest: '',
    productsUsed: '',
    areaAcres: '1',
    sprayDate: formatDateInput(Date.now()),
    repeatIntervalDays: '10',
    phiDays: '7',
    notes: '',
  });

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedForm.farmerName.trim() || !schedForm.cropName.trim()) return;
    const sprayMs = new Date(`${schedForm.sprayDate}T08:00:00`).getTime();
    const repeatDays = Math.max(1, Number(schedForm.repeatIntervalDays) || 10);
    const phiDays = Math.max(0, Number(schedForm.phiDays) || 7);
    const now = Date.now();

    const record: SprayScheduleRecord = {
      id: createId('spr'),
      farmerName: schedForm.farmerName.trim(),
      farmerPhone: schedForm.farmerPhone.trim(),
      cropName: schedForm.cropName.trim(),
      diseaseOrPest: schedForm.diseaseOrPest.trim(),
      productsUsed: schedForm.productsUsed.trim(),
      areaAcres: Math.max(0.1, Number(schedForm.areaAcres) || 1),
      sprayDateMillis: sprayMs,
      repeatIntervalDays: repeatDays,
      nextSprayDateMillis: sprayMs + repeatDays * 86400000,
      phiDays,
      safeHarvestDateMillis: sprayMs + phiDays * 86400000,
      status: 'SCHEDULED',
      notes: schedForm.notes.trim(),
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await saveSpraySchedule(record);
    setSchedModalOpen(false);
    setSchedForm({
      farmerName: '',
      farmerPhone: '',
      cropName: '',
      diseaseOrPest: '',
      productsUsed: '',
      areaAcres: '1',
      sprayDate: formatDateInput(Date.now()),
      repeatIntervalDays: '10',
      phiDays: '7',
      notes: '',
    });
  };

  const handleCompleteAndRepeat = async (s: SprayScheduleRecord) => {
    const now = Date.now();
    await saveSpraySchedule({ ...s, status: 'COMPLETED', updatedAtMillis: now });
    const nextSprayBase = now;
    const nextRecord: SprayScheduleRecord = {
      ...s,
      id: createId('spr'),
      sprayDateMillis: nextSprayBase,
      nextSprayDateMillis: nextSprayBase + s.repeatIntervalDays * 86400000,
      safeHarvestDateMillis: nextSprayBase + s.phiDays * 86400000,
      status: 'SCHEDULED',
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await saveSpraySchedule(nextRecord);
    showToast(`Completed & scheduled next repeat in ${s.repeatIntervalDays} days`);
  };

  const getScheduleBadge = (s: SprayScheduleRecord) => {
    if (s.status === 'COMPLETED') return { label: 'Completed', cls: 'badge-success' };
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    const endToday = new Date();
    endToday.setHours(23, 59, 59, 999);
    if (s.nextSprayDateMillis < startToday.getTime()) {
      return { label: 'Overdue', cls: 'badge-danger' };
    }
    if (s.nextSprayDateMillis <= endToday.getTime()) {
      return { label: 'Due Today', cls: 'badge-warning' };
    }
    return { label: 'Upcoming', cls: 'badge-info' };
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Spray & Dosage Tools"
        subtitle="Calculator, tank-mix checker & PHI schedules"
        onBack={() => navigate('home')}
      />

      {/* 3-Tab Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl app-surface-variant border app-border">
        <button
          type="button"
          onClick={() => setTab('calc')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
            tab === 'calc' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span className="truncate">Dosage</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('mix')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
            tab === 'mix' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          <FlaskConical className="w-4 h-4 shrink-0" />
          <span className="truncate">Mix Check</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('schedule')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
            tab === 'schedule' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          <CalendarClock className="w-4 h-4 shrink-0" />
          <span className="truncate">PHI ({spraySchedules.length})</span>
        </button>
      </div>

      {/* TAB 1: DOSAGE CALCULATOR */}
      {tab === 'calc' && (
        <div className="space-y-4">
          <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            {products.length > 0 && (
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">
                  Quick Fill from Shop Product (optional)
                </label>
                <select
                  value={calcProductId}
                  onChange={(e) => handlePickCalcProduct(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
                >
                  <option value="">-- Enter dosage manually --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.tradeName} {p.dosage ? `(${p.dosage})` : ''} · {formatCurrency(p.sellingPrice)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Farm Area</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={areaValue}
                  onChange={(e) => setAreaValue(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Area Unit</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['acres', 'guntas'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setAreaUnit(u)}
                      className={`min-h-[46px] rounded-xl text-xs font-bold border capitalize ${
                        areaUnit === u
                          ? 'app-primary-bg border-transparent'
                          : 'app-surface-variant app-border'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {areaUnit === 'guntas' && (
              <p className="text-[11px] app-text-muted">
                40 guntas = 1 acre ({calcOutput.acres.toFixed(2)} acres)
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Water / Acre (L)</label>
                <input
                  type="number"
                  min={1}
                  value={waterPerAcre}
                  onChange={(e) => setWaterPerAcre(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Tank Capacity (L)</label>
                <input
                  type="number"
                  min={1}
                  value={tankCapacity}
                  onChange={(e) => setTankCapacity(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Dosage Rate</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={dosageRate}
                  onChange={(e) => setDosageRate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Dosage Unit</label>
                <select
                  value={dosageUnit}
                  onChange={(e) =>
                    setDosageUnit(e.target.value as 'ml/L' | 'g/L' | 'ml/acre' | 'g/acre')
                  }
                  className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
                >
                  <option value="ml/L">ml / Litre</option>
                  <option value="g/L">g / Litre</option>
                  <option value="ml/acre">ml / Acre</option>
                  <option value="g/acre">g / Acre</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">
                  Pack Size ({calcOutput.unitLabel})
                </label>
                <input
                  type="number"
                  min={1}
                  value={packSize}
                  onChange={(e) => setPackSize(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Pack Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={packPrice}
                  onChange={(e) => setPackPrice(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
            </div>
          </section>

          {/* Calculated Output Grid */}
          <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <h3 className="text-sm font-bold">Spray Mix Summary</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-2xl app-surface-variant p-3">
                <p className="text-xs app-text-muted">Total Water</p>
                <p className="text-lg font-extrabold font-mono-num mt-0.5">
                  {Math.round(calcOutput.totalWater)} L
                </p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <p className="text-xs app-text-muted">Tanks Needed</p>
                <p className="text-lg font-extrabold font-mono-num mt-0.5">
                  {calcOutput.tanksNeeded.toFixed(1)}
                </p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <p className="text-xs app-text-muted">Dose per Tank</p>
                <p className="text-lg font-extrabold font-mono-num mt-0.5">
                  {calcOutput.dosePerTank.toFixed(1)} {calcOutput.unitLabel}
                </p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <p className="text-xs app-text-muted">Total Chemical</p>
                <p className="text-lg font-extrabold font-mono-num mt-0.5">
                  {calcOutput.totalChemical.toFixed(1)} {calcOutput.unitLabel}
                </p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <p className="text-xs app-text-muted">Packs Needed</p>
                <p className="text-lg font-extrabold font-mono-num mt-0.5">
                  {calcOutput.packsNeeded}
                </p>
              </div>
              <div className="rounded-2xl badge-success p-3">
                <p className="text-xs opacity-85">Estimated Cost</p>
                <p className="text-lg font-extrabold font-mono-num mt-0.5">
                  {formatCurrency(calcOutput.estCost)}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: TANK-MIX COMPATIBILITY CHECKER */}
      {tab === 'mix' && (
        <div className="space-y-4">
          <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <h2 className="text-sm font-bold">Pick 2+ Products or Chemicals</h2>

            {products.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) addShopProductToMix(e.target.value);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              >
                <option value="">+ Add from Shop Products...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.tradeName} ({p.chemicalComposition || p.category})
                  </option>
                ))}
              </select>
            )}

            <form onSubmit={addCustomChemToMix} className="flex gap-2">
              <SuggestionInput
                className="flex-1"
                value={customChem}
                onChange={setCustomChem}
                suggestions={mixChemSuggestions}
                placeholder="Or type product / chemical (e.g. Copper Oxychloride, Neem Oil)..."
              />
              <button
                type="submit"
                className="min-h-[46px] px-4 rounded-xl app-primary-bg font-bold text-sm shrink-0"
              >
                Add
              </button>
            </form>

            {mixItems.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {mixItems.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl app-surface-variant border app-border text-xs font-semibold"
                  >
                    <span>{m.label}</span>
                    <button
                      type="button"
                      onClick={() => setMixItems((prev) => prev.filter((x) => x.id !== m.id))}
                      className="p-0.5 hover:opacity-70"
                      aria-label={`Remove ${m.label}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {mixItems.length >= 2 && (
            <section
              className={`rounded-[20px] p-5 border space-y-3 ${
                mixEvaluation.status === 'INCOMPATIBLE'
                  ? 'badge-danger border-red-300'
                  : mixEvaluation.status === 'CAUTION'
                  ? 'badge-warning border-amber-300'
                  : 'badge-success border-emerald-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {mixEvaluation.status === 'INCOMPATIBLE' ? (
                  <ShieldAlert className="w-6 h-6 shrink-0" />
                ) : mixEvaluation.status === 'CAUTION' ? (
                  <TriangleAlert className="w-6 h-6 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-6 h-6 shrink-0" />
                )}
                <h3 className="text-base font-extrabold">{mixEvaluation.title}</h3>
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed">
                {mixEvaluation.reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: SPRAY SCHEDULES & PHI REMINDERS */}
      {tab === 'schedule' && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSchedModalOpen(true)}
            className="w-full min-h-[48px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Farmer Spray & PHI Reminder</span>
          </button>

          {spraySchedules.length === 0 ? (
            <EmptyStateCard
              icon={<CalendarClock className="w-7 h-7" />}
              title="No Spray Schedules Yet"
              description="Track farmer spray dates, repeat intervals, and safe harvest (PHI) dates."
            />
          ) : (
            <div className="space-y-3">
              {spraySchedules.map((s) => {
                const badge = getScheduleBadge(s);
                return (
                  <div
                    key={s.id}
                    className="rounded-[18px] app-surface border app-border p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-xs app-text-muted font-mono-num">
                            {s.areaAcres} ac
                          </span>
                        </div>
                        <h3 className="text-base font-bold mt-1">
                          {s.farmerName} · {s.cropName}
                        </h3>
                        {s.diseaseOrPest && (
                          <p className="text-xs app-text-muted">Target: {s.diseaseOrPest}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteSchedTarget(s)}
                        className="min-h-[38px] min-w-[38px] rounded-xl badge-danger flex items-center justify-center shrink-0"
                        aria-label="Delete schedule"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {s.productsUsed && (
                      <p className="text-xs app-surface-variant rounded-xl p-2.5 font-medium">
                        Products: {s.productsUsed}
                      </p>
                    )}

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-xl app-surface-variant p-2.5">
                        <p className="text-[10px] app-text-muted">Last Spray</p>
                        <p className="font-bold font-mono-num mt-0.5">
                          {formatDateShort(s.sprayDateMillis)}
                        </p>
                      </div>
                      <div className="rounded-xl app-surface-variant p-2.5">
                        <p className="text-[10px] app-text-muted">Next ({s.repeatIntervalDays}d)</p>
                        <p className="font-bold font-mono-num mt-0.5">
                          {formatDateShort(s.nextSprayDateMillis)}
                        </p>
                      </div>
                      <div className="rounded-xl badge-success p-2.5">
                        <p className="text-[10px] opacity-80">Safe Harvest (PHI {s.phiDays}d)</p>
                        <p className="font-bold font-mono-num mt-0.5">
                          {formatDateShort(s.safeHarvestDateMillis)}
                        </p>
                      </div>
                    </div>

                    {s.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        onClick={() => handleCompleteAndRepeat(s)}
                        className="w-full min-h-[44px] rounded-xl app-primary-bg text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Mark Completed & Schedule Next Repeat</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* New Schedule Modal */}
      <ModalSheet
        open={schedModalOpen}
        onClose={() => setSchedModalOpen(false)}
        title="New Spray Schedule & PHI"
      >
        <form onSubmit={handleSaveSchedule} className="space-y-3">
          {customers.length > 0 && (
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">
                Pick Customer (optional)
              </label>
              <select
                value=""
                onChange={(e) => {
                  const c = customers.find((x) => x.id === e.target.value);
                  if (c) {
                    setSchedForm((prev) => ({
                      ...prev,
                      farmerName: c.name,
                      farmerPhone: c.phoneNumber,
                    }));
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              >
                <option value="">-- Select saved customer --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.village ? `(${c.village})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Farmer Name *</label>
              <input
                type="text"
                required
                value={schedForm.farmerName}
                onChange={(e) => setSchedForm({ ...schedForm, farmerName: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Phone</label>
              <input
                type="tel"
                value={schedForm.farmerPhone}
                onChange={(e) => setSchedForm({ ...schedForm, farmerPhone: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Crop Name *</label>
              <SuggestionInput
                required
                value={schedForm.cropName}
                onChange={(val) => setSchedForm({ ...schedForm, cropName: val })}
                suggestions={cropSuggestions}
                placeholder="e.g. Paddy, Tomato"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Disease / Pest</label>
              <SuggestionInput
                multiSeparator=","
                value={schedForm.diseaseOrPest}
                onChange={(val) => setSchedForm({ ...schedForm, diseaseOrPest: val })}
                suggestions={pestSuggestions}
                placeholder="e.g. Blast, Thrips"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">
              Products Used <span className="font-normal opacity-75">(use + for mixes)</span>
            </label>
            <SuggestionInput
              multiSeparator="+"
              value={schedForm.productsUsed}
              onChange={(val) => setSchedForm({ ...schedForm, productsUsed: val })}
              suggestions={scheduleProductSuggestions}
              placeholder="e.g. Amistar Top 1ml/L + Sticker"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Spray Date</label>
              <input
                type="date"
                value={schedForm.sprayDate}
                onChange={(e) => setSchedForm({ ...schedForm, sprayDate: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Area (Acres)</label>
              <input
                type="number"
                step="0.1"
                value={schedForm.areaAcres}
                onChange={(e) => setSchedForm({ ...schedForm, areaAcres: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Repeat Interval (days)</label>
              <input
                type="number"
                min={1}
                value={schedForm.repeatIntervalDays}
                onChange={(e) => setSchedForm({ ...schedForm, repeatIntervalDays: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">PHI Wait (days)</label>
              <input
                type="number"
                min={0}
                value={schedForm.phiDays}
                onChange={(e) => setSchedForm({ ...schedForm, phiDays: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Notes</label>
            <textarea
              rows={2}
              value={schedForm.notes}
              onChange={(e) => setSchedForm({ ...schedForm, notes: e.target.value })}
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm">
            Save Spray Schedule
          </button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={!!deleteSchedTarget}
        title="Delete Spray Schedule"
        message={`Delete spray reminder for ${deleteSchedTarget?.farmerName} (${deleteSchedTarget?.cropName})?`}
        onConfirm={async () => {
          if (deleteSchedTarget) await removeSpraySchedule(deleteSchedTarget.id);
          setDeleteSchedTarget(null);
        }}
        onCancel={() => setDeleteSchedTarget(null)}
      />
    </div>
  );
};
