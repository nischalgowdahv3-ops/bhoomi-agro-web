import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Link2,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  QrCode,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { lookupQrProduct } from '../services/agronomyApi';
import {
  AUTOCOMPLETE_COMPANIES,
  AUTOCOMPLETE_COMPOSITIONS,
  AUTOCOMPLETE_DOSAGES,
  createId,
  formatCurrency,
  PRODUCT_CATEGORIES,
  type Product,
  type ProductCategory,
} from '../types/models';
import { ModalSheet, PageHeader, ProductQrLabelModal } from '../components/ui/CommonUI';

interface CartItem {
  productId: string;
  quantity: number;
}

interface CompletedReceipt {
  billNo: string;
  dateStr: string;
  customerName: string;
  customerPhone: string;
  items: { name: string; dosage: string; qty: number; unitPrice: number; total: number }[];
  grandTotal: number;
}

function extractCanonicalKeys(raw: string): string[] {
  const keys = new Set<string>();
  const trimmed = raw.trim();
  if (!trimmed) return [];
  keys.add(trimmed.toLowerCase());
  keys.add(trimmed.slice(0, 80).toLowerCase());

  // GS1 GTIN extraction
  const gtin = trimmed.match(/(?:\/01\/|\(01\)|^01)(\d{8,14})/);
  if (gtin) keys.add(gtin[1].toLowerCase());

  // Bhoomi JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj.id) keys.add(String(obj.id).toLowerCase());
      if (obj.barcode) keys.add(String(obj.barcode).toLowerCase());
    } catch {
      // ignore
    }
  }
  return Array.from(keys);
}

export const QrScannerScreen: React.FC = () => {
  const {
    products,
    customers,
    shopProfile,
    saveProduct,
    adjustProductStock,
    navigate,
    showToast,
  } = useApp();

  const [mode, setMode] = useState<'stock_in' | 'sale'>('stock_in');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  // Stock In mode states
  const [matchedProductId, setMatchedProductId] = useState<string | null>(null);
  const [stockQty, setStockQty] = useState<number>(10);
  const [stockNote, setStockNote] = useState('');
  const [qrLabelProduct, setQrLabelProduct] = useState<Product | null>(null);

  // New Scanned Product modal
  const [newProdModalOpen, setNewProdModalOpen] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [draftProduct, setDraftProduct] = useState<{
    tradeName: string;
    company: string;
    category: ProductCategory;
    chemicalComposition: string;
    dosage: string;
    purchasePrice: string;
    sellingPrice: string;
    stockQuantity: string;
    expiryDate: string;
    barcode: string;
  }>({
    tradeName: '',
    company: '',
    category: 'Insecticides',
    chemicalComposition: '',
    dosage: '',
    purchasePrice: '0',
    sellingPrice: '0',
    stockQuantity: '1',
    expiryDate: '',
    barcode: '',
  });

  // Customer Sale mode states
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walk-in');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [quickPickQuery, setQuickPickQuery] = useState('');
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const modeRef = useRef(mode);
  const productsRef = useRef(products);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const findProductByScan = (rawPayload: string): Product | undefined => {
    const keys = extractCanonicalKeys(rawPayload);
    if (!keys.length) return undefined;
    return productsRef.current.find((p) => {
      const pId = p.id.toLowerCase();
      const pBc = p.barcode.trim().toLowerCase();
      return keys.some((k) => k === pId || (pBc && (k === pBc || pBc.includes(k) || k.includes(pBc))));
    });
  };

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { productId: product.id, quantity: 1 }];
    });
    showToast(`Added "${product.tradeName}" to bill`);
  };

  const handleDecodedPayload = async (rawPayload: string) => {
    const cleaned = rawPayload.trim();
    if (!cleaned) return;

    const now = Date.now();
    if (lastScanRef.current.text === cleaned && now - lastScanRef.current.at < 2200) {
      return;
    }
    lastScanRef.current = { text: cleaned, at: now };

    const existing = findProductByScan(cleaned);

    if (modeRef.current === 'sale') {
      if (existing) {
        addToCart(existing);
        return;
      }
      showToast('Scanned code not in inventory — switch to Stock In to register it.', 'info');
      return;
    }

    // Stock In / Add mode
    if (existing) {
      setMatchedProductId(existing.id);
      setStockQty(10);
      setStockNote('');
      showToast(`Matched: ${existing.tradeName}`);
      return;
    }

    // NEW product QR -> automatically extract & open pre-filled Save Scanned Product dialog
    setMatchedProductId(null);
    setLookupLoading(true);
    setLinkMode(false);
    const fallbackBarcode = cleaned.slice(0, 80);

    try {
      const extracted = await lookupQrProduct(cleaned);
      setDraftProduct({
        tradeName: extracted.tradeName || '',
        company: extracted.company || '',
        category: PRODUCT_CATEGORIES.includes(extracted.category)
          ? extracted.category
          : 'Insecticides',
        chemicalComposition: extracted.chemicalComposition || '',
        dosage: extracted.dosage || '',
        purchasePrice: '0',
        sellingPrice: String(extracted.sellingPrice || 0),
        stockQuantity: '1',
        expiryDate: extracted.expiryDate || '',
        barcode: (extracted.barcode || fallbackBarcode).slice(0, 80),
      });
      setNewProdModalOpen(true);
    } catch {
      // Fallback prefill with canonical barcode so user can still save immediately offline
      setDraftProduct({
        tradeName: '',
        company: '',
        category: 'Insecticides',
        chemicalComposition: '',
        dosage: '',
        purchasePrice: '0',
        sellingPrice: '0',
        stockQuantity: '1',
        expiryDate: '',
        barcode: fallbackBarcode,
      });
      setNewProdModalOpen(true);
      showToast('Offline/lookup unavailable — review & save scanned barcode manually', 'info');
    } finally {
      setLookupLoading(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    await stopCamera();
    setCameraActive(true);
    // Allow container div to mount
    setTimeout(async () => {
      try {
        const html5Qr = new Html5Qrcode('bhoomi-qr-reader');
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            handleDecodedPayload(decodedText);
          },
          () => {
            // ignore per-frame miss
          }
        );
      } catch (err) {
        setCameraActive(false);
        setCameraError(
          err instanceof Error
            ? `Camera access issue: ${err.message}. Allow camera access in Safari Settings or use manual code entry below.`
            : 'Unable to open rear camera. Use manual barcode/QR input below.'
        );
      }
    }, 80);
  };

  const matchedProduct = useMemo(
    () => products.find((p) => p.id === matchedProductId) || null,
    [products, matchedProductId]
  );

  const handleConfirmStockIn = async () => {
    if (!matchedProduct || stockQty <= 0) return;
    await adjustProductStock(
      matchedProduct.id,
      'STOCK_IN',
      stockQty,
      stockNote.trim() || 'QR Stock In'
    );
    showToast(`Added +${stockQty} to ${matchedProduct.tradeName}`);
    setStockNote('');
  };

  const handleSaveScannedProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftProduct.tradeName.trim()) {
      showToast('Please enter Product Trade Name', 'error');
      return;
    }
    const now = Date.now();
    const initialQty = Math.max(0, Number(draftProduct.stockQuantity) || 0);
    const created: Product = {
      id: createId('prod'),
      tradeName: draftProduct.tradeName.trim(),
      company: draftProduct.company.trim(),
      category: draftProduct.category,
      chemicalComposition: draftProduct.chemicalComposition.trim(),
      dosage: draftProduct.dosage.trim(),
      purchasePrice: Math.max(0, Number(draftProduct.purchasePrice) || 0),
      sellingPrice: Math.max(0, Number(draftProduct.sellingPrice) || 0),
      stockQuantity: initialQty,
      expiryDate: draftProduct.expiryDate.trim(),
      barcode: draftProduct.barcode.trim().slice(0, 80),
      createdAtMillis: now,
      updatedAtMillis: now,
    };
    await saveProduct(created);
    setNewProdModalOpen(false);
    setMatchedProductId(created.id);
  };

  const handleLinkToExisting = async (existing: Product) => {
    const updated: Product = {
      ...existing,
      barcode: draftProduct.barcode.trim().slice(0, 80),
      updatedAtMillis: Date.now(),
    };
    await saveProduct(updated, true);
    showToast(`Linked barcode to "${existing.tradeName}"`);
    setNewProdModalOpen(false);
    setLinkMode(false);
    setMatchedProductId(existing.id);
  };

  // Cart helpers
  const cartRows = useMemo(() => {
    return cart
      .map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) return null;
        return {
          product: prod,
          quantity: item.quantity,
          lineTotal: prod.sellingPrice * item.quantity,
        };
      })
      .filter((x): x is { product: Product; quantity: number; lineTotal: number } => x !== null);
  }, [cart, products]);

  const grandTotal = useMemo(
    () => cartRows.reduce((sum, r) => sum + r.lineTotal, 0),
    [cartRows]
  );

  const handleCompleteSale = async () => {
    if (!cartRows.length) return;
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const customerName = customer ? customer.name : 'Walk-in Customer';
    const customerPhone = customer ? customer.phoneNumber : '';

    for (const row of cartRows) {
      await adjustProductStock(
        row.product.id,
        'STOCK_OUT',
        row.quantity,
        `Customer Sale (${customerName})`
      );
    }

    const billNo = `BAT-${String(Date.now()).slice(-6)}`;
    setReceipt({
      billNo,
      dateStr: new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      customerName,
      customerPhone,
      items: cartRows.map((r) => ({
        name: r.product.tradeName,
        dosage: r.product.dosage,
        qty: r.quantity,
        unitPrice: r.product.sellingPrice,
        total: r.lineTotal,
      })),
      grandTotal,
    });
    setCart([]);
    showToast(`Sale completed — ${formatCurrency(grandTotal)}`);
  };

  const handleShareReceipt = async () => {
    if (!receipt) return;
    const lines = [
      `${shopProfile.shopName}`,
      shopProfile.shopAddress ? shopProfile.shopAddress : '',
      shopProfile.shopPhone ? `Ph: ${shopProfile.shopPhone}` : '',
      `Bill: ${receipt.billNo} · ${receipt.dateStr}`,
      `Customer: ${receipt.customerName}${receipt.customerPhone ? ` (${receipt.customerPhone})` : ''}`,
      '--------------------------------',
      ...receipt.items.map(
        (i) =>
          `${i.name}${i.dosage ? ` [${i.dosage}]` : ''}\n  ${i.qty} x ${formatCurrency(i.unitPrice)} = ${formatCurrency(i.total)}`
      ),
      '--------------------------------',
      `GRAND TOTAL: ${formatCurrency(receipt.grandTotal)}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: `Bill ${receipt.billNo}`, text: lines });
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(lines);
      showToast('Bill receipt copied to clipboard');
    } catch {
      showToast('Ready to print receipt', 'info');
    }
  };

  const filteredQuickPick = useMemo(() => {
    const q = quickPickQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 6);
    return products
      .filter(
        (p) =>
          p.tradeName.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.chemicalComposition.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, quickPickQuery]);

  const filteredLinkProducts = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.tradeName.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.chemicalComposition.toLowerCase().includes(q)
    );
  }, [products, linkSearch]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="QR Stock & Billing"
        subtitle="Scan barcodes, GS1 links & checkout"
        onBack={() => navigate('home')}
      />

      {/* Segmented Mode Control */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl app-surface-variant border app-border">
        <button
          type="button"
          onClick={() => setMode('stock_in')}
          className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition ${
            mode === 'stock_in' ? 'app-primary-bg shadow-xs' : 'app-text-muted'
          }`}
        >
          <PackagePlus className="w-4 h-4" />
          <span>Stock In / Add</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('sale')}
          className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition ${
            mode === 'sale' ? 'app-primary-bg shadow-xs' : 'app-text-muted'
          }`}
        >
          <ShoppingCart className="w-4 h-4" />
          <span>Customer Sale {cart.length > 0 ? `(${cart.length})` : ''}</span>
        </button>
      </div>

      {/* Live Rear Camera Scanner + Manual Input */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 app-primary-text" />
            <h2 className="text-sm font-bold">
              {mode === 'stock_in' ? 'Scan Product QR / Barcode' : 'Scan Products to Add to Bill'}
            </h2>
          </div>
          <button
            type="button"
            onClick={cameraActive ? stopCamera : startCamera}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              cameraActive ? 'bg-red-600 text-white' : 'app-primary-bg'
            }`}
          >
            {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            <span>{cameraActive ? 'Stop Camera' : 'Start Camera'}</span>
          </button>
        </div>

        {cameraActive && (
          <div className="rounded-2xl overflow-hidden bg-black border app-border">
            <div id="bhoomi-qr-reader" className="w-full min-h-[260px]" />
          </div>
        )}

        {cameraError && (
          <div className="rounded-xl badge-warning p-3 text-xs font-medium">{cameraError}</div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualInput.trim()) {
              handleDecodedPayload(manualInput);
              setManualInput('');
            }
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Paste QR URL, GS1 link, or enter barcode..."
            className="flex-1 min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
          <button
            type="submit"
            disabled={lookupLoading}
            className="min-h-[46px] px-4 rounded-xl app-primary-bg font-semibold text-sm shrink-0 flex items-center gap-1.5"
          >
            {lookupLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Process'}
          </button>
        </form>
      </section>

      {lookupLoading && (
        <div className="rounded-2xl app-surface border app-border p-5 flex items-center gap-3">
          <Loader2 className="w-5 h-5 app-primary-text animate-spin shrink-0" />
          <div className="text-sm">
            <p className="font-bold">Extracting product details from scanned QR...</p>
            <p className="text-xs app-text-muted">Parsing GS1 link / web product metadata</p>
          </div>
        </div>
      )}

      {/* MODE 1: STOCK IN / ADD */}
      {mode === 'stock_in' && matchedProduct && (
        <section className="rounded-[20px] app-surface border app-border p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="badge-success px-2 py-0.5 rounded text-[11px] font-bold">
                Matched Product
              </span>
              <h3 className="text-lg font-extrabold mt-1 truncate">{matchedProduct.tradeName}</h3>
              <p className="text-xs app-text-muted">
                {[matchedProduct.company, matchedProduct.category, matchedProduct.chemicalComposition]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQrLabelProduct(matchedProduct)}
              className="min-h-[40px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <QrCode className="w-4 h-4 app-primary-text" />
              <span>QR Label</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl app-surface-variant p-3">
              <p className="text-xs app-text-muted">Current Stock</p>
              <p className="text-xl font-extrabold font-mono-num">{matchedProduct.stockQuantity}</p>
            </div>
            <div className="rounded-xl app-surface-variant p-3">
              <p className="text-xs app-text-muted">Selling Price</p>
              <p className="text-xl font-extrabold font-mono-num">
                {formatCurrency(matchedProduct.sellingPrice)}
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold app-text-muted mb-2">Quick Add Quantity</p>
            <div className="grid grid-cols-5 gap-2 mb-3">
              {[1, 5, 10, 25, 50].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setStockQty(n)}
                  className={`min-h-[44px] rounded-xl font-mono-num font-bold text-sm border transition ${
                    stockQty === n
                      ? 'app-primary-bg border-transparent'
                      : 'app-surface-variant app-border'
                  }`}
                >
                  +{n}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                type="number"
                min={1}
                value={stockQty}
                onChange={(e) => setStockQty(Math.max(1, Number(e.target.value) || 0))}
                placeholder="Quantity to add"
                className="min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
              <input
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="Batch / invoice note (optional)"
                className="min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirmStockIn}
            className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add +{stockQty} to Stock</span>
          </button>
        </section>
      )}

      {/* MODE 2: CUSTOMER SALE */}
      {mode === 'sale' && (
        <section className="space-y-4">
          {/* Customer Selector */}
          <div className="rounded-[20px] app-surface border app-border p-4 space-y-2.5">
            <label className="block text-xs font-bold app-text-muted">Customer for Bill</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-semibold"
            >
              <option value="walk-in">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.village ? `(${c.village})` : ''} {c.phoneNumber ? `· ${c.phoneNumber}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Pick Products to add without camera */}
          <div className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quickPickQuery}
                onChange={(e) => setQuickPickQuery(e.target.value)}
                placeholder="Or search shop product to add to cart..."
                className="w-full min-h-[44px] pl-10 pr-3 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
            {filteredQuickPick.length === 0 ? (
              <p className="text-xs app-text-muted text-center py-2">
                No products in inventory yet. Add products first or scan a new QR code in Stock In mode.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {filteredQuickPick.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    className="p-3 rounded-xl app-surface-variant border app-border text-left flex items-center justify-between gap-2 active:scale-[0.98]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{p.tradeName}</p>
                      <p className="text-[11px] app-text-muted font-mono-num">
                        {formatCurrency(p.sellingPrice)} · Stock {p.stockQuantity}
                      </p>
                    </div>
                    <Plus className="w-4 h-4 app-primary-text shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Cart */}
          <div className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Sale Cart ({cartRows.length} items)</h3>
              {cartRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-semibold text-red-600"
                >
                  Clear Cart
                </button>
              )}
            </div>

            {cartRows.length === 0 ? (
              <p className="text-xs app-text-muted py-4 text-center">
                Scan product QR/barcodes or tap a product above to build a customer bill.
              </p>
            ) : (
              <>
                <div className="divide-y divide-[var(--outline)]/50">
                  {cartRows.map(({ product, quantity, lineTotal }) => (
                    <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold truncate">{product.tradeName}</p>
                        <p className="text-xs app-text-muted truncate">
                          {formatCurrency(product.sellingPrice)} each · {product.dosage || 'No dosage'} ·{' '}
                          <span className={quantity > product.stockQuantity ? 'text-red-600 font-bold' : ''}>
                            Avail: {product.stockQuantity}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((c) =>
                                  c.productId === product.id ? { ...c, quantity: c.quantity - 1 } : c
                                )
                                .filter((c) => c.quantity > 0)
                            )
                          }
                          className="w-9 h-9 rounded-lg app-surface-variant border app-border flex items-center justify-center"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center font-mono-num font-bold text-sm">{quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((c) =>
                                c.productId === product.id ? { ...c, quantity: c.quantity + 1 } : c
                              )
                            )
                          }
                          className="w-9 h-9 rounded-lg app-surface-variant border app-border flex items-center justify-center"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((c) => c.productId !== product.id))}
                          className="w-9 h-9 rounded-lg text-red-600 flex items-center justify-center"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-right font-mono-num font-bold text-sm min-w-[68px]">
                        {formatCurrency(lineTotal)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t app-border flex items-center justify-between">
                  <span className="text-sm font-bold">Grand Total</span>
                  <span className="text-xl font-extrabold font-mono-num app-primary-text">
                    {formatCurrency(grandTotal)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleCompleteSale}
                  className="w-full min-h-[52px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Complete Sale & Deduct Stock</span>
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Save Scanned Product Modal (auto-opened for unknown QR codes) */}
      <ModalSheet
        open={newProdModalOpen}
        onClose={() => {
          setNewProdModalOpen(false);
          setLinkMode(false);
        }}
        title={linkMode ? 'Link to Existing Product' : 'Save Scanned Product'}
        subtitle={
          linkMode
            ? `Bind barcode "${draftProduct.barcode}" to an existing shop product`
            : 'Review extracted details and save in 1 tap'
        }
      >
        {!linkMode ? (
          <form onSubmit={handleSaveScannedProduct} className="space-y-3">
            {products.length > 0 && (
              <button
                type="button"
                onClick={() => setLinkMode(true)}
                className="w-full min-h-[44px] rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center justify-center gap-2"
              >
                <Link2 className="w-4 h-4 app-primary-text" />
                <span>Link to Existing Product Instead</span>
              </button>
            )}

            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Trade Name *</label>
              <input
                type="text"
                required
                value={draftProduct.tradeName}
                onChange={(e) => setDraftProduct({ ...draftProduct, tradeName: e.target.value })}
                placeholder="e.g. Coragen, Amistar Top"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Company</label>
                <input
                  type="text"
                  list="qr-companies-list"
                  value={draftProduct.company}
                  onChange={(e) => setDraftProduct({ ...draftProduct, company: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
                />
                <datalist id="qr-companies-list">
                  {AUTOCOMPLETE_COMPANIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Category</label>
                <select
                  value={draftProduct.category}
                  onChange={(e) =>
                    setDraftProduct({ ...draftProduct, category: e.target.value as ProductCategory })
                  }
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
              <label className="block text-xs font-semibold app-text-muted mb-1">
                Chemical Composition
              </label>
              <input
                type="text"
                list="qr-comp-list"
                value={draftProduct.chemicalComposition}
                onChange={(e) =>
                  setDraftProduct({ ...draftProduct, chemicalComposition: e.target.value })
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
              <datalist id="qr-comp-list">
                {AUTOCOMPLETE_COMPOSITIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Dosage</label>
                <input
                  type="text"
                  list="qr-dosage-list"
                  value={draftProduct.dosage}
                  onChange={(e) => setDraftProduct({ ...draftProduct, dosage: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
                />
                <datalist id="qr-dosage-list">
                  {AUTOCOMPLETE_DOSAGES.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Selling Price (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={draftProduct.sellingPrice}
                  onChange={(e) => setDraftProduct({ ...draftProduct, sellingPrice: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Opening Stock</label>
                <input
                  type="number"
                  min={0}
                  value={draftProduct.stockQuantity}
                  onChange={(e) => setDraftProduct({ ...draftProduct, stockQuantity: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold app-text-muted mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={draftProduct.expiryDate}
                  onChange={(e) => setDraftProduct({ ...draftProduct, expiryDate: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">
                Canonical Barcode / QR Key (max 80 chars)
              </label>
              <input
                type="text"
                maxLength={80}
                value={draftProduct.barcode}
                onChange={(e) => setDraftProduct({ ...draftProduct, barcode: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-xs font-mono-num"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm mt-2"
            >
              Save Product
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setLinkMode(false)}
              className="text-xs font-semibold app-primary-text"
            >
              ← Back to Create New Product
            </button>
            <input
              type="text"
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              placeholder="Search existing product..."
              className="w-full min-h-[44px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
            />
            <div className="divide-y divide-[var(--outline)]/50 max-h-72 overflow-y-auto">
              {filteredLinkProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleLinkToExisting(p)}
                  className="w-full py-3 flex items-center justify-between text-left"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{p.tradeName}</p>
                    <p className="text-xs app-text-muted truncate">{p.company || p.category}</p>
                  </div>
                  <span className="text-xs font-bold app-primary-text shrink-0">Link</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </ModalSheet>

      {/* Bill Receipt Modal */}
      <ModalSheet
        open={!!receipt}
        onClose={() => setReceipt(null)}
        title="Sale Receipt"
        subtitle={receipt?.billNo}
        maxWidth="max-w-sm"
      >
        {receipt && (
          <div className="space-y-4">
            <div
              id="bhoomi-print-area"
              className="thermal-80 rounded-2xl bg-white text-slate-900 border border-slate-200 p-4 text-xs space-y-2"
            >
              <div className="text-center border-b border-dashed border-slate-300 pb-2">
                <p className="font-extrabold text-sm">{shopProfile.shopName}</p>
                {shopProfile.shopAddress && <p className="text-[11px]">{shopProfile.shopAddress}</p>}
                {shopProfile.shopPhone && <p className="text-[11px]">Ph: {shopProfile.shopPhone}</p>}
                {shopProfile.licenseInfo && <p className="text-[10px]">Lic: {shopProfile.licenseInfo}</p>}
              </div>
              <div className="flex justify-between text-[11px]">
                <span>Bill: {receipt.billNo}</span>
                <span>{receipt.dateStr}</span>
              </div>
              <p className="text-[11px] font-semibold">
                Customer: {receipt.customerName}
                {receipt.customerPhone ? ` (${receipt.customerPhone})` : ''}
              </p>
              <div className="border-t border-b border-dashed border-slate-300 py-2 space-y-1.5">
                {receipt.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{item.name}</p>
                      <p className="text-[10px] text-slate-600">
                        {item.qty} × {formatCurrency(item.unitPrice)}
                        {item.dosage ? ` · ${item.dosage}` : ''}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold shrink-0">{formatCurrency(item.total)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between items-center text-sm font-extrabold pt-1">
                <span>TOTAL</span>
                <span className="font-mono-num">{formatCurrency(receipt.grandTotal)}</span>
              </div>
              <p className="text-center text-[10px] text-slate-500 pt-2">
                Thank you for visiting {shopProfile.shopName}
              </p>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={handleShareReceipt}
                className="flex-1 min-h-[48px] rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Bill Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[48px] px-4 rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
            </div>
          </div>
        )}
      </ModalSheet>

      <ProductQrLabelModal product={qrLabelProduct} onClose={() => setQrLabelProduct(null)} />
    </div>
  );
};
