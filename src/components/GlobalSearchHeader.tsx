import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Camera,
  ChevronRight,
  Database,
  FlaskConical,
  Globe,
  Leaf,
  Loader2,
  Package,
  Plus,
  QrCode,
  Search,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { searchAgronomyOnline } from '../services/agronomyApi';
import {
  createId,
  formatCurrency,
  type OnlineAgronomyResult,
  type Product,
} from '../types/models';
import {
  SUGGESTED_AGRO_PRODUCTS,
  SUGGESTED_COMPOSITIONS,
  SUGGESTED_CROPS,
  SUGGESTED_PESTS_DISEASES,
  type SuggestedAgroProduct,
} from '../data/agroSuggestions';
import { ModalSheet } from './ui/CommonUI';

interface HighlightTextProps {
  text: string;
  query: string;
}

const HighlightText: React.FC<HighlightTextProps> = ({ text, query }) => {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + q.length);
  const after = text.slice(idx + q.length);
  return (
    <>
      {before}
      <mark className="bg-[var(--primary)]/20 text-inherit rounded px-0.5 font-bold">{match}</mark>
      {after}
    </>
  );
};

interface FlatActionItem {
  id: string;
  run: () => void;
}

export const GlobalSearchHeader: React.FC = () => {
  const {
    shopProfile,
    products,
    customers,
    combinations,
    combinationTables,
    crops,
    pests,
    navigate,
    saveProduct,
    showToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResult, setOnlineResult] = useState<OnlineAgronomyResult | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmedQuery = query.trim().toLowerCase();

  // Close dropdown on click outside
  useEffect(() => {
    const onDocPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    return () => document.removeEventListener('mousedown', onDocPointerDown);
  }, []);

  // Reset active highlight when query changes
  useEffect(() => {
    setActiveIndex(-1);
    setOnlineError(null);
  }, [trimmedQuery]);

  const matches = useMemo(() => {
    if (!trimmedQuery) {
      return {
        inventory: [] as Product[],
        customers: [] as typeof customers,
        mixes: [] as typeof combinations,
        tables: [] as typeof combinationTables,
        crops: [] as typeof crops,
        pests: [] as typeof pests,
        catalogProducts: [] as SuggestedAgroProduct[],
        relatedTopics: [] as { label: string; kind: string; fill: string }[],
        total: 0,
      };
    }

    const inventory = products
      .filter(
        (p) =>
          p.tradeName.toLowerCase().includes(trimmedQuery) ||
          p.company.toLowerCase().includes(trimmedQuery) ||
          p.chemicalComposition.toLowerCase().includes(trimmedQuery) ||
          p.category.toLowerCase().includes(trimmedQuery) ||
          p.barcode.toLowerCase().includes(trimmedQuery) ||
          p.dosage.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 5);

    const matchedCustomers = customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(trimmedQuery) ||
          c.phoneNumber.toLowerCase().includes(trimmedQuery) ||
          c.alternatePhone.toLowerCase().includes(trimmedQuery) ||
          c.village.toLowerCase().includes(trimmedQuery) ||
          c.taluk.toLowerCase().includes(trimmedQuery) ||
          c.district.toLowerCase().includes(trimmedQuery) ||
          c.customerId.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 5);

    const mixes = combinations
      .filter(
        (m) =>
          m.productNames.toLowerCase().includes(trimmedQuery) ||
          m.chemicalComposition.toLowerCase().includes(trimmedQuery) ||
          m.targetPestOrDisease.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 3);

    const tables = combinationTables
      .filter(
        (t) =>
          t.cropName.toLowerCase().includes(trimmedQuery) ||
          t.diseaseName.toLowerCase().includes(trimmedQuery) ||
          t.cells.some((row) => row.some((cell) => cell.toLowerCase().includes(trimmedQuery)))
      )
      .slice(0, 3);

    const matchedCrops = crops
      .filter(
        (c) =>
          c.name.toLowerCase().includes(trimmedQuery) ||
          c.scientificName.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 3);

    const matchedPests = pests
      .filter(
        (p) =>
          p.name.toLowerCase().includes(trimmedQuery) ||
          p.affectedCrops.toLowerCase().includes(trimmedQuery) ||
          p.symptoms.toLowerCase().includes(trimmedQuery)
      )
      .slice(0, 3);

    // Reference Indian Agro Product Database (excluding trade names already matched in inventory)
    const ownedNames = new Set(inventory.map((p) => p.tradeName.toLowerCase()));
    const catalogProducts = SUGGESTED_AGRO_PRODUCTS.filter(
      (sp) =>
        !ownedNames.has(sp.tradeName.toLowerCase()) &&
        (sp.tradeName.toLowerCase().includes(trimmedQuery) ||
          sp.company.toLowerCase().includes(trimmedQuery) ||
          sp.chemicalComposition.toLowerCase().includes(trimmedQuery) ||
          sp.category.toLowerCase().includes(trimmedQuery))
    ).slice(0, 5);

    const relatedTopics: { label: string; kind: string; fill: string }[] = [];
    const seenTopic = new Set<string>();
    const pushTopic = (label: string, kind: string) => {
      const k = label.toLowerCase();
      if (seenTopic.has(k)) return;
      seenTopic.add(k);
      relatedTopics.push({ label, kind, fill: label });
    };

    for (const comp of SUGGESTED_COMPOSITIONS) {
      if (comp.toLowerCase().includes(trimmedQuery)) pushTopic(comp, 'Chemical');
      if (relatedTopics.length >= 4) break;
    }
    for (const pest of SUGGESTED_PESTS_DISEASES) {
      if (pest.toLowerCase().includes(trimmedQuery)) pushTopic(pest, 'Pest/Disease');
      if (relatedTopics.length >= 7) break;
    }
    for (const crop of SUGGESTED_CROPS) {
      if (crop.toLowerCase().includes(trimmedQuery)) pushTopic(crop, 'Crop');
      if (relatedTopics.length >= 9) break;
    }

    const total =
      inventory.length +
      matchedCustomers.length +
      mixes.length +
      tables.length +
      matchedCrops.length +
      matchedPests.length +
      catalogProducts.length +
      relatedTopics.length;

    return {
      inventory,
      customers: matchedCustomers,
      mixes,
      tables,
      crops: matchedCrops,
      pests: matchedPests,
      catalogProducts,
      relatedTopics,
      total,
    };
  }, [trimmedQuery, products, customers, combinations, combinationTables, crops, pests]);

  const closeAndClear = () => {
    setOpen(false);
    setQuery('');
    setOnlineError(null);
  };

  const handleSelectInventory = (p: Product) => {
    closeAndClear();
    navigate('products', { initialSearch: p.tradeName, initialProductId: p.id });
  };

  const handleSelectCustomer = (name: string) => {
    closeAndClear();
    navigate('customers', { initialSearch: name });
  };

  const handleQuickAddCatalogProduct = async (sp: SuggestedAgroProduct) => {
    const now = Date.now();
    await saveProduct({
      id: createId('prod'),
      tradeName: sp.tradeName,
      company: sp.company,
      category: sp.category,
      chemicalComposition: sp.chemicalComposition,
      dosage: sp.dosage,
      purchasePrice: 0,
      sellingPrice: 0,
      stockQuantity: 0,
      expiryDate: '',
      barcode: '',
      createdAtMillis: now,
      updatedAtMillis: now,
    });
    closeAndClear();
    navigate('products', { initialSearch: sp.tradeName });
  };

  const handleOnlineSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setOnlineLoading(true);
    setOnlineError(null);
    setOnlineResult(null);
    try {
      const res = await searchAgronomyOnline(q);
      setOnlineResult(res);
      setOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Online search failed.';
      setOnlineError(msg);
      showToast(msg, 'error');
    } finally {
      setOnlineLoading(false);
    }
  };

  const handleAddOnlineProduct = async () => {
    if (!onlineResult) return;
    const now = Date.now();
    await saveProduct({
      id: createId('prod'),
      tradeName: onlineResult.title,
      company: onlineResult.company,
      category: onlineResult.category,
      chemicalComposition: onlineResult.chemicalComposition,
      dosage: onlineResult.dosagePerLitre || onlineResult.dosagePerAcre,
      purchasePrice: 0,
      sellingPrice: 0,
      stockQuantity: 0,
      expiryDate: '',
      barcode: '',
      createdAtMillis: now,
      updatedAtMillis: now,
    });
    const addedName = onlineResult.title;
    setOnlineResult(null);
    setQuery('');
    navigate('products', { initialSearch: addedName });
  };

  // Flat list of keyboard-selectable items
  const flatItems = useMemo<FlatActionItem[]>(() => {
    const list: FlatActionItem[] = [];
    matches.inventory.forEach((p) =>
      list.push({ id: `inv-${p.id}`, run: () => handleSelectInventory(p) })
    );
    matches.customers.forEach((c) =>
      list.push({ id: `cust-${c.id}`, run: () => handleSelectCustomer(c.name) })
    );
    matches.catalogProducts.forEach((sp) =>
      list.push({
        id: `cat-${sp.tradeName}`,
        run: () => {
          setQuery(sp.tradeName);
          inputRef.current?.focus();
        },
      })
    );
    return list;
  }, [matches]);

  const handleKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter') {
      if (activeIndex >= 0 && flatItems[activeIndex]) {
        e.preventDefault();
        flatItems[activeIndex].run();
      } else if (query.trim()) {
        e.preventDefault();
        handleOnlineSearch();
      }
    }
  };

  let flatCursor = -1;

  return (
    <>
      <header className="sticky top-0 z-30 app-bg/95 backdrop-blur-md border-b app-border pt-safe">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <div ref={containerRef} className="relative">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  autoComplete="off"
                  onFocus={() => setOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOpen(true);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Search inventory, customers, chemicals, crops..."
                  aria-label="Global shop search"
                  className="w-full min-h-[46px] pl-10 pr-10 rounded-2xl app-surface border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)] shadow-2xs"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setOnlineError(null);
                      inputRef.current?.focus();
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl app-text-muted"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigate('qr')}
                className="min-h-[46px] min-w-[46px] rounded-2xl app-surface border app-border flex items-center justify-center app-primary-text active:scale-95 transition shrink-0"
                aria-label="Open QR Scanner"
                title="QR Stock & Billing Scanner"
              >
                <QrCode className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => navigate('disease-scanner')}
                className="min-h-[46px] min-w-[46px] rounded-2xl app-primary-bg flex items-center justify-center active:scale-95 transition shrink-0"
                aria-label="Open Crop Disease Camera"
                title="Crop Disease & Pest Photo Scanner"
              >
                <Camera className="w-5 h-5" />
              </button>
            </div>

            {/* Live Grouped Search Suggest Dropdown */}
            {open && trimmedQuery && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full mt-2 z-50 max-h-[75dvh] overflow-y-auto rounded-[20px] app-surface border app-border p-3.5 space-y-3.5 shadow-2xl"
              >
                {/* 1. Existing Inventory Matches */}
                {matches.inventory.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider app-text-muted flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 app-primary-text" />
                        Shop Inventory ({matches.inventory.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const q = query.trim();
                          closeAndClear();
                          navigate('products', { initialSearch: q });
                        }}
                        className="text-[11px] font-bold app-primary-text"
                      >
                        View all
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--outline)]/40">
                      {matches.inventory.map((p) => {
                        flatCursor += 1;
                        const isActive = activeIndex === flatCursor;
                        const isLow = p.stockQuantity <= shopProfile.lowStockThreshold;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectInventory(p)}
                            className={`w-full py-2.5 px-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition ${
                              isActive ? 'app-surface-variant' : 'hover:bg-[var(--surface-variant)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold truncate">
                                <HighlightText text={p.tradeName} query={query} />
                              </p>
                              <p className="text-xs app-text-muted truncate">
                                <HighlightText
                                  text={
                                    [p.company, p.chemicalComposition].filter(Boolean).join(' · ') ||
                                    p.category
                                  }
                                  query={query}
                                />
                              </p>
                            </div>
                            <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                              <span className="text-xs font-extrabold font-mono-num">
                                {formatCurrency(p.sellingPrice)}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono-num ${
                                  p.stockQuantity === 0
                                    ? 'badge-danger'
                                    : isLow
                                    ? 'badge-warning'
                                    : 'badge-success'
                                }`}
                              >
                                Qty {p.stockQuantity}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. Customer Matches */}
                {matches.customers.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider app-text-muted flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 app-primary-text" />
                        Customers ({matches.customers.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const q = query.trim();
                          closeAndClear();
                          navigate('customers', { initialSearch: q });
                        }}
                        className="text-[11px] font-bold app-primary-text"
                      >
                        View all
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--outline)]/40">
                      {matches.customers.map((c) => {
                        flatCursor += 1;
                        const isActive = activeIndex === flatCursor;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectCustomer(c.name)}
                            className={`w-full py-2.5 px-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition ${
                              isActive ? 'app-surface-variant' : 'hover:bg-[var(--surface-variant)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold truncate">
                                <HighlightText text={c.name} query={query} />
                              </p>
                              <p className="text-xs app-text-muted truncate">
                                <HighlightText
                                  text={[c.village, c.phoneNumber, c.customerId]
                                    .filter(Boolean)
                                    .join(' · ')}
                                  query={query}
                                />
                              </p>
                            </div>
                            <ChevronRight className="w-4 h-4 app-text-muted shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Saved Mixes, Combination Tables, Crops & Pests */}
                {(matches.mixes.length > 0 ||
                  matches.tables.length > 0 ||
                  matches.crops.length > 0 ||
                  matches.pests.length > 0) && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider app-text-muted flex items-center gap-1.5">
                      <FlaskConical className="w-3.5 h-3.5 app-primary-text" />
                      Saved Shop Records
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {matches.mixes.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            closeAndClear();
                            navigate('chemical-mixes');
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl app-surface-variant border app-border text-xs font-semibold flex items-center gap-1.5"
                        >
                          <FlaskConical className="w-3.5 h-3.5 app-primary-text" />
                          <span>{m.productNames}</span>
                        </button>
                      ))}
                      {matches.tables.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            closeAndClear();
                            navigate('combination-table');
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl app-surface-variant border app-border text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Table2 className="w-3.5 h-3.5 app-primary-text" />
                          <span>
                            {t.cropName} · {t.diseaseName}
                          </span>
                        </button>
                      ))}
                      {matches.crops.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            closeAndClear();
                            navigate('crops');
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl app-surface-variant border app-border text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Leaf className="w-3.5 h-3.5 app-primary-text" />
                          <span>{c.name}</span>
                        </button>
                      ))}
                      {matches.pests.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            closeAndClear();
                            navigate('pests');
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl app-surface-variant border app-border text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Bug className="w-3.5 h-3.5 text-amber-600" />
                          <span>{p.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. Indian Agro Product Database Matches */}
                {matches.catalogProducts.length > 0 && (
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider app-text-muted flex items-center gap-1.5 mb-1.5">
                      <Database className="w-3.5 h-3.5 app-primary-text" />
                      Product Database Suggestions
                    </span>
                    <div className="divide-y divide-[var(--outline)]/40">
                      {matches.catalogProducts.map((sp) => {
                        flatCursor += 1;
                        const isActive = activeIndex === flatCursor;
                        return (
                          <div
                            key={sp.tradeName}
                            className={`py-2 px-2.5 rounded-xl flex items-center justify-between gap-2 transition ${
                              isActive ? 'app-surface-variant' : 'hover:bg-[var(--surface-variant)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setQuery(sp.tradeName);
                                inputRef.current?.focus();
                              }}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p className="text-sm font-semibold truncate">
                                <HighlightText text={sp.tradeName} query={query} />{' '}
                                <span className="text-xs app-text-muted font-normal">
                                  ({sp.company})
                                </span>
                              </p>
                              <p className="text-[11px] app-text-muted truncate">
                                <HighlightText text={sp.chemicalComposition} query={query} /> ·{' '}
                                {sp.dosage}
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAddCatalogProduct(sp)}
                              className="min-h-[34px] px-2.5 rounded-xl app-surface-variant border app-border text-[11px] font-bold app-primary-text flex items-center gap-1 shrink-0 active:scale-95 transition"
                              title={`Add ${sp.tradeName} to Shop Inventory`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. Related Chemicals, Crops & Pests Topics */}
                {matches.relatedTopics.length > 0 && (
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider app-text-muted block mb-1.5">
                      Related Chemicals, Crops & Pests
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {matches.relatedTopics.map((t) => (
                        <button
                          key={`${t.kind}-${t.label}`}
                          type="button"
                          onClick={() => {
                            setQuery(t.fill);
                            inputRef.current?.focus();
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl app-surface-variant border app-border text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition"
                        >
                          <span>
                            <HighlightText text={t.label} query={query} />
                          </span>
                          <span className="text-[10px] app-text-muted">· {t.kind}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matches.total === 0 && (
                  <p className="text-xs app-text-muted text-center py-1">
                    No inventory, customer, or catalog matches for &ldquo;{query.trim()}&rdquo;.
                  </p>
                )}

                {/* 6. Online Agronomy Lookup Action */}
                <div className="pt-2 border-t app-border space-y-2">
                  <button
                    type="button"
                    onClick={handleOnlineSearch}
                    disabled={onlineLoading}
                    className="w-full min-h-[44px] px-4 rounded-xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60"
                  >
                    {onlineLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                    <span className="truncate">
                      {onlineLoading
                        ? 'Searching Indian agronomy...'
                        : `Search Online for "${query.trim()}"`}
                    </span>
                  </button>

                  {onlineError && (
                    <div className="rounded-xl badge-danger p-3 text-xs font-medium leading-relaxed">
                      {onlineError}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Online Agronomy Result Modal */}
      <ModalSheet
        open={!!onlineResult}
        onClose={() => setOnlineResult(null)}
        title={onlineResult?.title || 'Online Agronomy Info'}
        subtitle={onlineResult ? `${onlineResult.company} · ${onlineResult.category}` : undefined}
      >
        {onlineResult && (
          <div className="space-y-4 text-sm">
            <div className="rounded-2xl app-surface-variant p-3.5 space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-xs app-text-muted">Chemical Composition</span>
                <span className="font-semibold text-right">
                  {onlineResult.chemicalComposition || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs app-text-muted">Dosage / Litre</span>
                <span className="font-semibold font-mono-num text-right">
                  {onlineResult.dosagePerLitre || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs app-text-muted">Dosage / Acre</span>
                <span className="font-semibold font-mono-num text-right">
                  {onlineResult.dosagePerAcre || '—'}
                </span>
              </div>
            </div>

            <div>
              <p className="text-xs font-bold app-text-muted mb-1">Target Pests / Diseases</p>
              <p>{onlineResult.targetPestsOrDiseases}</p>
            </div>

            <div>
              <p className="text-xs font-bold app-text-muted mb-1">Compatible Crops</p>
              <p>{onlineResult.compatibleCrops}</p>
            </div>

            <div>
              <p className="text-xs font-bold app-text-muted mb-1">Agronomy Summary</p>
              <p className="leading-relaxed">{onlineResult.summary}</p>
            </div>

            <div className="rounded-2xl badge-warning p-3.5 text-xs leading-relaxed">
              <p className="font-bold mb-1">Safety & PHI Notes</p>
              <p>{onlineResult.safetyNotes}</p>
            </div>

            <button
              type="button"
              onClick={handleAddOnlineProduct}
              className="w-full min-h-[48px] rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Add to Shop Products</span>
            </button>
          </div>
        )}
      </ModalSheet>
    </>
  );
};
