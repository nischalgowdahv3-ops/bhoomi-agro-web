import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Boxes, History, Search, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatDateShort,
  getExpiryStatus,
  STOCK_MOVEMENT_TYPES,
  type Product,
  type StockMovementType,
} from '../types/models';
import { EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';
import { LiveCounterStrip } from '../components/LiveCounterStrip';

export const StockControlScreen: React.FC = () => {
  const {
    products,
    stockLogs,
    shopProfile,
    lowStockProducts,
    expiringProducts,
    adjustProductStock,
    navigate,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<'inventory' | 'logs'>('inventory');
  const [search, setSearch] = useState('');
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [movementType, setMovementType] = useState<StockMovementType>('STOCK_IN');
  const [qtyInput, setQtyInput] = useState('10');
  const [reason, setReason] = useState('');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.tradeName.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openAdjust = (p: Product) => {
    setAdjustTarget(p);
    setMovementType('STOCK_IN');
    setQtyInput('10');
    setReason('');
  };

  const handleSaveAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const qty = Math.max(0, Number(qtyInput) || 0);
    if (movementType !== 'ADJUSTMENT' && qty <= 0) {
      showToast('Enter a quantity greater than 0', 'error');
      return;
    }
    const updated = await adjustProductStock(adjustTarget.id, movementType, qty, reason);
    if (updated) {
      showToast(`Stock updated: ${updated.tradeName} is now ${updated.stockQuantity}`);
    }
    setAdjustTarget(null);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock Control"
        subtitle={`${lowStockProducts.length} low stock · ${expiringProducts.length} expiry alerts`}
        rightAction={
          <button
            type="button"
            onClick={() => navigate('qr')}
            className="min-h-[44px] px-3.5 rounded-2xl app-primary-bg text-xs font-bold"
          >
            QR Stock In
          </button>
        }
      />

      <LiveCounterStrip />

      {/* Segmented Tabs */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl app-surface-variant border app-border">
        <button
          type="button"
          onClick={() => setTab('inventory')}
          className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${
            tab === 'inventory' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>Stock Levels ({products.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${
            tab === 'logs' ? 'app-primary-bg' : 'app-text-muted'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Audit Logs ({stockLogs.length})</span>
        </button>
      </div>

      {tab === 'inventory' ? (
        <>
          <div className="relative">
            <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products to adjust stock..."
              className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl app-surface border app-border text-sm"
            />
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyStateCard
              icon={<Boxes className="w-7 h-7" />}
              title="No Products to Manage"
              description="Add products first to track stock levels, low-stock alerts, and audit logs."
              actionLabel="Go to Products"
              onAction={() => navigate('products')}
            />
          ) : (
            <div className="space-y-2.5">
              {filteredProducts.map((p) => {
                const isLow = p.stockQuantity <= shopProfile.lowStockThreshold;
                const exp = getExpiryStatus(p.expiryDate, shopProfile.expiryWarningDays);
                return (
                  <div
                    key={p.id}
                    className="rounded-[18px] app-surface border app-border p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{p.tradeName}</p>
                      <p className="text-xs app-text-muted truncate">
                        {[p.company, p.category].filter(Boolean).join(' · ')}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono-num ${
                            p.stockQuantity === 0
                              ? 'badge-danger'
                              : isLow
                              ? 'badge-warning'
                              : 'badge-success'
                          }`}
                        >
                          Qty: {p.stockQuantity}
                        </span>
                        {(exp === 'expired' || exp === 'expiring') && (
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              exp === 'expired' ? 'badge-danger' : 'badge-warning'
                            }`}
                          >
                            {exp === 'expired' ? 'Expired' : `Exp ${p.expiryDate}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAdjust(p)}
                      className="min-h-[44px] px-3.5 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 app-primary-text" />
                      <span>Adjust</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : stockLogs.length === 0 ? (
        <EmptyStateCard
          icon={<History className="w-7 h-7" />}
          title="No Stock Movements Yet"
          description="Every Stock In, Customer Sale (Stock Out), and Manual Adjustment will be logged here automatically."
        />
      ) : (
        <div className="rounded-[20px] app-surface border app-border divide-y divide-[var(--outline)]/50 overflow-hidden">
          {stockLogs.map((log) => (
            <div key={log.id} className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    log.movementType === 'STOCK_IN'
                      ? 'badge-success'
                      : log.movementType === 'STOCK_OUT'
                      ? 'badge-danger'
                      : 'badge-info'
                  }`}
                >
                  {log.movementType === 'STOCK_IN' ? (
                    <ArrowDownLeft className="w-4 h-4" />
                  ) : (
                    <ArrowUpRight className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{log.productName}</p>
                  <p className="text-xs app-text-muted truncate">
                    {log.reason} · {formatDateShort(log.createdAtMillis)}
                  </p>
                  <p className="text-[11px] app-text-muted font-mono-num mt-0.5">
                    {log.previousQuantity} → {log.newQuantity} · {log.performedByEmail}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-extrabold font-mono-num shrink-0 ${
                  log.quantityDelta > 0
                    ? 'badge-success'
                    : log.quantityDelta < 0
                    ? 'badge-danger'
                    : 'badge-info'
                }`}
              >
                {log.quantityDelta > 0 ? `+${log.quantityDelta}` : log.quantityDelta}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Stock Adjustment Dialog */}
      <ModalSheet
        open={!!adjustTarget}
        onClose={() => setAdjustTarget(null)}
        title="Adjust Stock"
        subtitle={
          adjustTarget ? `${adjustTarget.tradeName} (Current: ${adjustTarget.stockQuantity})` : ''
        }
      >
        <form onSubmit={handleSaveAdjust} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {STOCK_MOVEMENT_TYPES.map((mt) => (
              <button
                key={mt}
                type="button"
                onClick={() => {
                  setMovementType(mt);
                  if (mt === 'ADJUSTMENT' && adjustTarget) {
                    setQtyInput(String(adjustTarget.stockQuantity));
                  } else {
                    setQtyInput('10');
                  }
                }}
                className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                  movementType === mt
                    ? 'app-primary-bg border-transparent'
                    : 'app-surface-variant app-border'
                }`}
              >
                {mt === 'STOCK_IN' ? 'Stock In' : mt === 'STOCK_OUT' ? 'Stock Out' : 'Set Exact'}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">
              {movementType === 'ADJUSTMENT' ? 'New Exact Stock Quantity' : 'Quantity'}
            </label>
            <input
              type="number"
              min={0}
              required
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl app-surface-variant border app-border text-base font-mono-num font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Reason / Reference</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Distributor invoice #214, Damaged pack, Audit count"
              className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm">
            Confirm Stock Update
          </button>
        </form>
      </ModalSheet>
    </div>
  );
};
