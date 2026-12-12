import React, { useEffect, useMemo, useState } from 'react';
import { Edit2, Package, Plus, QrCode, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createId,
  formatCurrency,
  getExpiryStatus,
  PRODUCT_CATEGORIES,
  type Product,
  type ProductCategory,
} from '../types/models';
import {
  ConfirmDialog,
  EmptyStateCard,
  ModalSheet,
  PageHeader,
  ProductQrLabelModal,
} from '../components/ui/CommonUI';
import { SuggestionInput, type SuggestionOption } from '../components/ui/SuggestionInput';
import { LiveCounterStrip } from '../components/LiveCounterStrip';
import {
  SUGGESTED_AGRO_PRODUCTS,
  SUGGESTED_COMPANIES,
  SUGGESTED_COMPOSITIONS,
  SUGGESTED_DOSAGES_ACRE,
  SUGGESTED_DOSAGES_LITRE,
  type SuggestedAgroProduct,
} from '../data/agroSuggestions';

const emptyForm = () => ({
  tradeName: '',
  company: '',
  category: 'Insecticides' as ProductCategory,
  chemicalComposition: '',
  dosage: '',
  purchasePrice: '',
  sellingPrice: '',
  stockQuantity: '0',
  expiryDate: '',
  barcode: '',
});

export const ProductsScreen: React.FC = () => {
  const { products, shopProfile, routeParams, saveProduct, removeProduct, navigate } = useApp();

  const [search, setSearch] = useState(routeParams.initialSearch || '');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [alertFilter, setAlertFilter] = useState<'all' | 'low' | 'expiry'>('all');

  useEffect(() => {
    if (routeParams.initialSearch) {
      setSearch(routeParams.initialSearch);
      setSelectedCategory('All');
      setAlertFilter('all');
    }
  }, [routeParams.initialSearch]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [qrProduct, setQrProduct] = useState<Product | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (alertFilter === 'low' && p.stockQuantity > shopProfile.lowStockThreshold) return false;
      if (alertFilter === 'expiry') {
        const st = getExpiryStatus(p.expiryDate, shopProfile.expiryWarningDays);
        if (st !== 'expired' && st !== 'expiring') return false;
      }
      if (!q) return true;
      return (
        p.tradeName.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.chemicalComposition.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCategory, alertFilter, shopProfile]);

  const searchSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const p of products) {
      opts.push({
        value: p.tradeName,
        subtitle: [p.company, p.chemicalComposition].filter(Boolean).join(' · '),
        badge: 'In Shop',
      });
    }
    for (const sp of SUGGESTED_AGRO_PRODUCTS) {
      opts.push({
        value: sp.tradeName,
        subtitle: `${sp.company} · ${sp.chemicalComposition}`,
        badge: sp.category,
      });
    }
    for (const c of SUGGESTED_COMPOSITIONS) {
      opts.push({ value: c, badge: 'Chemical' });
    }
    for (const comp of SUGGESTED_COMPANIES) {
      opts.push({ value: comp, badge: 'Company' });
    }
    return opts;
  }, [products]);

  const tradeNameSuggestions = useMemo<SuggestionOption[]>(() => {
    const opts: SuggestionOption[] = [];
    for (const p of products) {
      opts.push({
        value: p.tradeName,
        subtitle: [p.company, p.chemicalComposition].filter(Boolean).join(' · '),
        badge: 'Saved',
        meta: {
          tradeName: p.tradeName,
          company: p.company,
          category: p.category,
          chemicalComposition: p.chemicalComposition,
          dosage: p.dosage,
        } satisfies SuggestedAgroProduct,
      });
    }
    for (const sp of SUGGESTED_AGRO_PRODUCTS) {
      opts.push({
        value: sp.tradeName,
        subtitle: `${sp.company} · ${sp.chemicalComposition}`,
        badge: sp.category,
        meta: sp,
      });
    }
    return opts;
  }, [products]);

  const companySuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = products.map((p) => p.company).filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_COMPANIES])).map((value) => ({ value }));
  }, [products]);

  const compositionSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = products.map((p) => p.chemicalComposition).filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_COMPOSITIONS])).map((value) => ({ value }));
  }, [products]);

  const dosageSuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = products.map((p) => p.dosage).filter(Boolean);
    return Array.from(new Set([...saved, ...SUGGESTED_DOSAGES_LITRE, ...SUGGESTED_DOSAGES_ACRE])).map(
      (value) => ({ value })
    );
  }, [products]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      tradeName: p.tradeName,
      company: p.company,
      category: p.category,
      chemicalComposition: p.chemicalComposition,
      dosage: p.dosage,
      purchasePrice: String(p.purchasePrice),
      sellingPrice: String(p.sellingPrice),
      stockQuantity: String(p.stockQuantity),
      expiryDate: p.expiryDate,
      barcode: p.barcode,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.tradeName.trim()) return;
    const now = Date.now();
    const record: Product = {
      id: editing ? editing.id : createId('prod'),
      tradeName: form.tradeName.trim(),
      company: form.company.trim(),
      category: form.category,
      chemicalComposition: form.chemicalComposition.trim(),
      dosage: form.dosage.trim(),
      purchasePrice: Math.max(0, Number(form.purchasePrice) || 0),
      sellingPrice: Math.max(0, Number(form.sellingPrice) || 0),
      stockQuantity: Math.max(0, Number(form.stockQuantity) || 0),
      expiryDate: form.expiryDate.trim(),
      barcode: form.barcode.trim().slice(0, 80),
      createdAtMillis: editing ? editing.createdAtMillis : now,
      updatedAtMillis: now,
    };
    await saveProduct(record);
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Products"
        subtitle={`${products.length} products across 8 categories`}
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

      <LiveCounterStrip />

      {/* Search + Alert filter */}
      <div className="space-y-2.5">
        <SuggestionInput
          value={search}
          onChange={setSearch}
          suggestions={searchSuggestions}
          showOnFocusEmpty={false}
          clearable
          leftIcon={<Search className="w-4 h-4 app-text-muted" />}
          placeholder="Search trade name, company, composition, barcode..."
          inputClassName="w-full min-h-[46px] pr-4 rounded-2xl app-surface border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
        />

        {/* 8 Category Filter Chips */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {(['All', ...PRODUCT_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${
                selectedCategory === cat
                  ? 'app-primary-bg border-transparent'
                  : 'app-surface app-border'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {(
            [
              { id: 'all', label: 'All Stock' },
              { id: 'low', label: 'Low Stock' },
              { id: 'expiry', label: 'Expiry Alerts' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setAlertFilter(f.id)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border ${
                alertFilter === f.id
                  ? 'app-primary-bg border-transparent'
                  : 'app-surface-variant app-border'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product List */}
      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<Package className="w-7 h-7" />}
          title={products.length === 0 ? 'No Products Added Yet' : 'No Matching Products'}
          description={
            products.length === 0
              ? 'Add your first agrochemical, seed, or fertilizer product — or scan a QR code or import from Excel.'
              : 'Try adjusting your search or category filter.'
          }
          actionLabel={products.length === 0 ? 'Add First Product' : undefined}
          onAction={products.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {filtered.map((p) => {
            const isLow = p.stockQuantity <= shopProfile.lowStockThreshold;
            const expStatus = getExpiryStatus(p.expiryDate, shopProfile.expiryWarningDays);
            return (
              <div
                key={p.id}
                className="rounded-[18px] app-surface border app-border p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap text-xs app-text-muted mb-1">
                      <span className="font-semibold">{p.category}</span>
                      {p.company && (
                        <>
                          <span>·</span>
                          <span>{p.company}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-bold leading-snug">{p.tradeName}</h3>
                    {p.chemicalComposition && (
                      <p className="text-xs app-text-muted mt-0.5">{p.chemicalComposition}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base font-extrabold font-mono-num app-primary-text">
                      {formatCurrency(p.sellingPrice)}
                    </p>
                    {p.purchasePrice > 0 && (
                      <p className="text-[11px] app-text-muted font-mono-num">
                        Buy {formatCurrency(p.purchasePrice)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold font-mono-num ${
                      p.stockQuantity === 0
                        ? 'badge-danger'
                        : isLow
                        ? 'badge-warning'
                        : 'badge-success'
                    }`}
                  >
                    Stock: {p.stockQuantity}
                  </span>
                  {p.dosage && (
                    <span className="px-2 py-0.5 rounded-md app-surface-variant font-medium">
                      Dose: {p.dosage}
                    </span>
                  )}
                  {p.expiryDate && (
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold font-mono-num ${
                        expStatus === 'expired'
                          ? 'badge-danger'
                          : expStatus === 'expiring'
                          ? 'badge-warning'
                          : 'app-surface-variant'
                      }`}
                    >
                      {expStatus === 'expired' ? `Expired ${p.expiryDate}` : `Exp ${p.expiryDate}`}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t app-border gap-2">
                  <button
                    type="button"
                    onClick={() => setQrProduct(p)}
                    className="min-h-[40px] px-3 rounded-xl app-surface-variant text-xs font-semibold flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5 app-primary-text" />
                    <span>QR Label</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => navigate('stock')}
                      className="min-h-[40px] px-3 rounded-xl app-surface-variant text-xs font-semibold"
                    >
                      Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="min-h-[40px] min-w-[40px] rounded-xl app-surface-variant flex items-center justify-center"
                      aria-label={`Edit ${p.tradeName}`}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="min-h-[40px] min-w-[40px] rounded-xl badge-danger flex items-center justify-center"
                      aria-label={`Delete ${p.tradeName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Product' : 'Add Product'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Trade Name *</label>
            <SuggestionInput
              required
              value={form.tradeName}
              onChange={(val) => setForm({ ...form, tradeName: val })}
              onSelectOption={(opt) => {
                const meta = opt.meta as SuggestedAgroProduct | undefined;
                if (meta) {
                  setForm((prev) => ({
                    ...prev,
                    tradeName: meta.tradeName,
                    company: prev.company.trim() || meta.company,
                    category: meta.category || prev.category,
                    chemicalComposition: prev.chemicalComposition.trim() || meta.chemicalComposition,
                    dosage: prev.dosage.trim() || meta.dosage,
                  }));
                }
              }}
              suggestions={tradeNameSuggestions}
              placeholder="e.g. Amistar Top, Confidor, Coragen"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Company</label>
              <SuggestionInput
                value={form.company}
                onChange={(val) => setForm({ ...form, company: val })}
                suggestions={companySuggestions}
                placeholder="Syngenta, Bayer..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Chemical Composition</label>
            <SuggestionInput
              value={form.chemicalComposition}
              onChange={(val) => setForm({ ...form, chemicalComposition: val })}
              suggestions={compositionSuggestions}
              placeholder="e.g. Imidacloprid 17.8% SL"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Dosage</label>
              <SuggestionInput
                value={form.dosage}
                onChange={(val) => setForm({ ...form, dosage: val })}
                suggestions={dosageSuggestions}
                placeholder="e.g. 1 ml/L"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Expiry Date</label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Purchase ₹</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Selling ₹</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Stock Qty</label>
              <input
                type="number"
                min={0}
                value={form.stockQuantity}
                onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">
              Barcode / QR Code (up to 80 chars)
            </label>
            <input
              type="text"
              maxLength={80}
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
              placeholder="EAN / GTIN / QR key"
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
            />
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm mt-2">
            {editing ? 'Update Product' : 'Save Product'}
          </button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Product"
        message={`Delete "${deleteTarget?.tradeName}" from your inventory?`}
        onConfirm={async () => {
          if (deleteTarget) await removeProduct(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ProductQrLabelModal product={qrProduct} onClose={() => setQrProduct(null)} />
    </div>
  );
};
