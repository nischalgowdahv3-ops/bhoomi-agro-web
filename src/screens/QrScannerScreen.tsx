import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  CameraOff,
  CheckCircle2,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  QrCode,
  ScanSearch,
  Search,
  Share2,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { identifyProductLensPhoto, lookupQrProduct } from '../services/agronomyApi';
import {
  AUTOCOMPLETE_COMPANIES,
  AUTOCOMPLETE_COMPOSITIONS,
  AUTOCOMPLETE_DOSAGES,
  createId,
  formatCurrency,
  PRODUCT_CATEGORIES,
  type Product,
  type ProductCategory,
  type ProductLensResult,
} from '../types/models';
import {
  captureVideoFrameFast,
  compressImageFileFast,
  getCachedLensResult,
  hashBase64Image,
  isQrOrUrlPayload,
  matchInventoryForLens,
  matchInventoryForLensSearch,
  setCachedLensResult,
  type InventoryProductMatch,
} from '../utils/productMatcher';
import { ModalSheet, PageHeader, ProductQrLabelModal } from '../components/ui/CommonUI';
import { LiveCounterStrip } from '../components/LiveCounterStrip';

type ScannerMode = 'stock_in' | 'lens' | 'sale';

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

  const gtin = trimmed.match(/(?:\/01\/|\(01\)|^01)(\d{8,14})/);
  if (gtin) keys.add(gtin[1].toLowerCase());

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

function buildTradeNameWithPack(tradeName: string, packSize: string): string {
  const name = tradeName.trim();
  const pack = packSize.trim();
  if (!pack) return name;
  if (name.toLowerCase().includes(pack.toLowerCase())) return name;
  return `${name} ${pack}`.trim().slice(0, 140);
}

export const QrScannerScreen: React.FC = () => {
  const {
    products,
    customers,
    shopProfile,
    saveProduct,
    adjustProductStock,
    checkoutSaleCart,
    navigate,
    showToast,
  } = useApp();

  const [mode, setMode] = useState<ScannerMode>('stock_in');
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerMinimized, setScannerMinimized] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  // Stock In mode states
  const [matchedProductId, setMatchedProductId] = useState<string | null>(null);
  const [stockQty, setStockQty] = useState<number>(10);
  const [stockNote, setStockNote] = useState('');
  const [stockSubmitting, setStockSubmitting] = useState(false);
  const [qrLabelProduct, setQrLabelProduct] = useState<Product | null>(null);

  // Product Lens mode states
  const [lensSearchQuery, setLensSearchQuery] = useState('');
  const [lensAnalyzing, setLensAnalyzing] = useState(false);
  const [lensError, setLensError] = useState<string | null>(null);
  const [lensResult, setLensResult] = useState<ProductLensResult | null>(null);
  const [lensPreviewUrl, setLensPreviewUrl] = useState<string | null>(null);
  const [lensFromCache, setLensFromCache] = useState(false);

  // New Scanned / Lens Product modal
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

  // Customer Sale Bill mode states
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walk-in');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [quickPickQuery, setQuickPickQuery] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lensVideoRef = useRef<HTMLVideoElement | null>(null);
  const lensStreamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const resultPanelRef = useRef<HTMLDivElement | null>(null);
  const lastScanRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const modeRef = useRef<ScannerMode>(mode);
  const productsRef = useRef(products);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  const scrollToResults = useCallback(() => {
    window.setTimeout(() => {
      resultPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  }, []);

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    if (lensStreamRef.current) {
      lensStreamRef.current.getTracks().forEach((track) => track.stop());
      lensStreamRef.current = null;
    }
    if (lensVideoRef.current) {
      lensVideoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const findProductByScan = (rawPayload: string): Product | undefined => {
    const keys = extractCanonicalKeys(rawPayload);
    if (!keys.length) return undefined;
    return productsRef.current.find((p) => {
      const pId = p.id.toLowerCase();
      const pBc = p.barcode.trim().toLowerCase();
      return keys.some(
        (k) => k === pId || (pBc && (k === pBc || pBc.includes(k) || k.includes(pBc)))
      );
    });
  };

  const addToCart = useCallback(
    (product: Product) => {
      if (product.stockQuantity <= 0) {
        showToast(`"${product.tradeName}" is out of stock — restock first.`, 'error');
        return;
      }
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        if (existing) {
          if (existing.quantity >= product.stockQuantity) {
            showToast(`Max available stock (${product.stockQuantity}) reached in cart`, 'info');
            return prev;
          }
          return prev.map((i) =>
            i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i
          );
        }
        return [...prev, { productId: product.id, quantity: 1 }];
      });
      showToast(`Added "${product.tradeName}" to Sale Bill`);
    },
    [showToast]
  );

  const openStockInForProduct = useCallback(
    (product: Product) => {
      setMode('stock_in');
      setMatchedProductId(product.id);
      setStockQty(10);
      setStockNote('');
      setScannerMinimized(true);
      scrollToResults();
    },
    [scrollToResults]
  );

  const openAddProductFromLens = useCallback(
    (lens?: ProductLensResult | null, fallbackName?: string) => {
      setLinkMode(false);
      if (lens) {
        setDraftProduct({
          tradeName: buildTradeNameWithPack(lens.tradeName, lens.packSizeQuantity),
          company: lens.company || '',
          category: PRODUCT_CATEGORIES.includes(lens.category) ? lens.category : 'Insecticides',
          chemicalComposition: lens.chemicalComposition || '',
          dosage: lens.dosage || '',
          purchasePrice: '0',
          sellingPrice: lens.mrpPrice > 0 ? String(lens.mrpPrice) : '0',
          stockQuantity: '1',
          expiryDate: lens.expiryDate || '',
          barcode: '',
        });
      } else {
        setDraftProduct({
          tradeName: (fallbackName || '').trim(),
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
      }
      setNewProdModalOpen(true);
    },
    []
  );

  const handleDecodedPayload = async (rawPayload: string) => {
    const cleaned = rawPayload.trim();
    if (!cleaned) return;

    const now = Date.now();
    if (lastScanRef.current.text === cleaned && now - lastScanRef.current.at < 2000) {
      return;
    }
    lastScanRef.current = { text: cleaned, at: now };

    // Auto-collapse viewfinder immediately when a QR scan produces a result
    setScannerMinimized(true);
    await stopCamera();

    const existing = findProductByScan(cleaned);

    if (modeRef.current === 'sale') {
      if (existing) {
        addToCart(existing);
        scrollToResults();
        return;
      }
      showToast('Scanned code not in inventory — switch to Stock In to register it.', 'info');
      return;
    }

    if (existing) {
      setMatchedProductId(existing.id);
      setStockQty(10);
      setStockNote('');
      showToast(`Matched: ${existing.tradeName}`);
      scrollToResults();
      return;
    }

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

  const startCamera = useCallback(
    async (targetMode: ScannerMode = modeRef.current) => {
      setCameraError(null);
      setScannerMinimized(false);
      await stopCamera();
      setCameraActive(true);

      window.setTimeout(async () => {
        try {
          if (targetMode === 'lens') {
            if (!navigator.mediaDevices?.getUserMedia) {
              throw new Error('Live camera API unavailable in this browser.');
            }
            const stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
            lensStreamRef.current = stream;
            if (lensVideoRef.current) {
              lensVideoRef.current.srcObject = stream;
              await lensVideoRef.current.play().catch(() => {});
            }
          } else {
            const html5Qr = new Html5Qrcode('bhoomi-qr-reader');
            scannerRef.current = html5Qr;
            await html5Qr.start(
              { facingMode: 'environment' },
              { fps: 12, qrbox: { width: 210, height: 180 } },
              (decodedText) => {
                handleDecodedPayload(decodedText);
              },
              () => {
                // ignore per-frame miss
              }
            );
          }
        } catch (err) {
          setCameraActive(false);
          setCameraError(
            err instanceof Error
              ? `Camera access issue: ${err.message}. Allow camera permission or use Gallery / Search below.`
              : 'Unable to open rear camera. Use Gallery upload or search input below.'
          );
        }
      }, 90);
    },
    [stopCamera]
  );

  const handleModeSwitch = async (nextMode: ScannerMode) => {
    const wasActive = cameraActive;
    await stopCamera();
    setMode(nextMode);
    setCameraError(null);
    if (wasActive && !scannerMinimized) {
      startCamera(nextMode);
    }
  };

  // Fast Product Lens analysis with 640px JPEG 0.75 + in-memory image hash cache
  const analyzeLensImage = async (captured: {
    base64: string;
    mimeType: string;
    dataUrl: string;
  }) => {
    setLensError(null);
    setLensPreviewUrl(captured.dataUrl);
    setLensSearchQuery('');
    setLensFromCache(false);
    // Automatically collapse viewfinder as soon as analysis starts!
    setScannerMinimized(true);
    await stopCamera();
    scrollToResults();

    const hash = await hashBase64Image(captured.base64);
    const cached = getCachedLensResult(hash);
    if (cached) {
      setLensResult(cached);
      setLensFromCache(true);
      showToast(`Instant match from cache: ${cached.tradeName || 'Product identified'}`);
      scrollToResults();
      return;
    }

    setLensAnalyzing(true);
    try {
      const res = await identifyProductLensPhoto(captured.base64, captured.mimeType);
      setCachedLensResult(hash, res);
      setLensResult(res);
      scrollToResults();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Product Lens identification failed.';
      setLensError(msg);
      showToast(msg, 'error');
    } finally {
      setLensAnalyzing(false);
    }
  };

  const handleCaptureLensFrame = async () => {
    if (!lensVideoRef.current || !cameraActive) {
      await startCamera('lens');
      return;
    }
    const captured = captureVideoFrameFast(lensVideoRef.current, 640, 0.75);
    if (!captured || !captured.base64) {
      showToast('Camera frame not ready yet — hold steady and tap again', 'info');
      return;
    }
    await analyzeLensImage(captured);
  };

  const handleGalleryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (mode !== 'lens') setMode('lens');
      const compressed = await compressImageFileFast(file, 640, 0.75);
      await analyzeLensImage(compressed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not read photo', 'error');
    }
  };

  const handleLensSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lensSearchQuery.trim();
    if (!q) return;
    // Only switch to QR flow for web URLs, Bhoomi QR tags, or GS1 links
    if (isQrOrUrlPayload(q)) {
      setMode('stock_in');
      handleDecodedPayload(q);
      setLensSearchQuery('');
      return;
    }
    setLensResult(null);
    setLensPreviewUrl(null);
    setLensError(null);
    setScannerMinimized(true);
    stopCamera();
    scrollToResults();
  };

  // Live Product Lens inventory matching (either from camera/gallery scan OR from instant text search)
  const activeLensQuery = lensSearchQuery.trim();
  const hasLensResultOrSearch = Boolean(lensResult || activeLensQuery || lensAnalyzing || lensError);

  const lensMatchSummary = useMemo(() => {
    if (activeLensQuery) {
      return matchInventoryForLensSearch(products, activeLensQuery);
    }
    if (lensResult) {
      return matchInventoryForLens(products, lensResult);
    }
    return null;
  }, [products, lensResult, activeLensQuery]);

  const matchedProduct = useMemo(
    () => products.find((p) => p.id === matchedProductId) || null,
    [products, matchedProductId]
  );

  const handleConfirmStockIn = async () => {
    if (!matchedProduct || stockQty <= 0) return;
    setStockSubmitting(true);
    try {
      const updated = await adjustProductStock(
        matchedProduct.id,
        'STOCK_IN',
        stockQty,
        stockNote.trim() || 'QR Stock In'
      );
      if (updated) {
        showToast(`Added +${stockQty} to ${matchedProduct.tradeName} (Live Stock: ${updated.stockQuantity})`);
        setStockNote('');
      }
    } finally {
      setStockSubmitting(false);
    }
  };

  const handleSaveScannedProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftProduct.tradeName.trim()) {
      showToast('Please enter Product Trade Name', 'error');
      return;
    }
    const now = Date.now();
    const initialQty = Math.max(0, Math.round(Number(draftProduct.stockQuantity) || 0));
    const created: Product = {
      id: createId('prod'),
      tradeName: draftProduct.tradeName.trim().slice(0, 140),
      company: draftProduct.company.trim().slice(0, 120),
      category: draftProduct.category,
      chemicalComposition: draftProduct.chemicalComposition.trim().slice(0, 300),
      dosage: draftProduct.dosage.trim().slice(0, 120),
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
    if (mode === 'stock_in') {
      setMatchedProductId(created.id);
    }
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
    if (!cartRows.length || checkingOut) return;
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const customerName = customer ? customer.name : 'Walk-in Customer';
    const customerPhone = customer ? customer.phoneNumber : '';

    setCheckingOut(true);
    try {
      const ok = await checkoutSaleCart(
        cartRows.map((r) => ({ product: r.product, quantity: r.quantity })),
        customerName
      );
      if (!ok) return;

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
      showToast(`Atomic sale completed — ${formatCurrency(grandTotal)}`);
    } finally {
      setCheckingOut(false);
    }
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
    const list = !q
      ? products
      : products.filter(
          (p) =>
            p.tradeName.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q) ||
            p.chemicalComposition.toLowerCase().includes(q) ||
            p.company.toLowerCase().includes(q)
        );
    return [...list]
      .sort((a, b) => Number(b.stockQuantity > 0) - Number(a.stockQuantity > 0))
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

  const renderLensMatchCard = (item: InventoryProductMatch) => {
    const { product: p, isAvailable, isExactOrBrand, matchLabels } = item;
    if (isAvailable) {
      return (
        <div
          key={p.id}
          className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/85 dark:bg-emerald-950/35 p-3.5 space-y-2.5 shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold tracking-wide uppercase">
                  <BadgeCheck className="w-3 h-3" />
                  {isExactOrBrand ? 'IN YOUR LIST • AVAILABLE' : 'AVAILABLE IN LIST'}
                </span>
                {matchLabels.slice(0, 2).map((lbl) => (
                  <span
                    key={lbl}
                    className="px-2 py-0.5 rounded-md bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 text-[10px] font-bold"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
              <h4 className="text-sm font-extrabold leading-snug">{p.tradeName}</h4>
              <p className="text-xs app-text-muted truncate">
                {[p.company, p.chemicalComposition].filter(Boolean).join(' · ') || p.category}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-base font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
                {formatCurrency(p.sellingPrice)}
              </p>
              <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 text-[11px] font-extrabold font-mono-num">
                {p.stockQuantity} in stock
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                addToCart(p);
                setMode('sale');
              }}
              className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Add to Bill</span>
            </button>
            <button
              type="button"
              onClick={() => openStockInForProduct(p)}
              className="min-h-[42px] px-3 rounded-xl app-surface border border-emerald-500/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>Stock In</span>
            </button>
          </div>
        </div>
      );
    }

    // Muted out-of-stock card
    return (
      <div
        key={p.id}
        className="rounded-2xl border border-red-400/70 bg-red-50/70 dark:bg-red-950/25 p-3.5 space-y-2.5 opacity-90"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold uppercase">
                OUT OF STOCK
              </span>
              {matchLabels.slice(0, 2).map((lbl) => (
                <span
                  key={lbl}
                  className="px-2 py-0.5 rounded-md bg-red-600/10 text-red-700 dark:text-red-300 text-[10px] font-bold"
                >
                  {lbl}
                </span>
              ))}
            </div>
            <h4 className="text-sm font-bold leading-snug">{p.tradeName}</h4>
            <p className="text-xs app-text-muted truncate">
              {[p.company, p.chemicalComposition].filter(Boolean).join(' · ') || p.category}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-bold font-mono-num app-text-muted">
              {formatCurrency(p.sellingPrice)}
            </p>
            <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md badge-danger text-[11px] font-bold font-mono-num">
              0 left
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled
            className="min-h-[40px] px-3 rounded-xl bg-red-200/60 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-xs font-bold cursor-not-allowed"
          >
            Out of Stock
          </button>
          <button
            type="button"
            onClick={() => openStockInForProduct(p)}
            className="min-h-[40px] px-3 rounded-xl app-surface border app-border text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <PackagePlus className="w-3.5 h-3.5 app-primary-text" />
            <span>Restock</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      <PageHeader
        title="QR & Product Lens"
        subtitle="Stock In, AI Bottle Lens & Atomic Sale Bill"
        onBack={() => navigate('home')}
      />

      {/* Live Multi-Counter Sync Status Strip */}
      <LiveCounterStrip compact />

      {/* Hidden Gallery Photo Input for Product Lens */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleGalleryFileChange}
        className="hidden"
      />

      {/* 3-Mode Segmented Control: Stock In | Product Lens | Sale Bill */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl app-surface-variant border app-border">
        <button
          type="button"
          onClick={() => handleModeSwitch('stock_in')}
          className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
            mode === 'stock_in' ? 'app-primary-bg shadow-xs' : 'app-text-muted'
          }`}
        >
          <PackagePlus className="w-4 h-4 shrink-0" />
          <span className="truncate">Stock In</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('lens')}
          className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
            mode === 'lens' ? 'app-primary-bg shadow-xs' : 'app-text-muted'
          }`}
        >
          <ScanSearch className="w-4 h-4 shrink-0" />
          <span className="truncate">Product Lens</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('sale')}
          className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
            mode === 'sale' ? 'app-primary-bg shadow-xs' : 'app-text-muted'
          }`}
        >
          <ShoppingCart className="w-4 h-4 shrink-0" />
          <span className="truncate">Sale Bill{cart.length > 0 ? ` (${cart.length})` : ''}</span>
        </button>
      </div>

      {/* Compact / Auto-Minimizing Scanner Bar & Viewfinder */}
      <section className="rounded-[20px] app-surface border app-border p-3.5 space-y-3">
        {scannerMinimized ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setScannerMinimized(false);
                startCamera(mode);
              }}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl app-surface-variant border app-border flex items-center justify-between gap-2 text-left active:scale-[0.99] transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Camera className="w-4 h-4 app-primary-text shrink-0" />
                <span className="text-xs font-bold truncate">
                  {lensAnalyzing || lookupLoading
                    ? 'Analyzing Product...'
                    : 'Result Ready • Tap to Scan Again'}
                </span>
              </div>
              <Maximize2 className="w-4 h-4 app-text-muted shrink-0" />
            </button>

            {mode === 'lens' && (
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[44px] px-3 rounded-xl app-primary-bg text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-95 transition"
                title="Pick Bottle/Pack Photo from Gallery"
              >
                <ImageIcon className="w-4 h-4" />
                <span>Gallery</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {mode === 'lens' ? (
                  <ScanSearch className="w-5 h-5 app-primary-text shrink-0" />
                ) : (
                  <QrCode className="w-5 h-5 app-primary-text shrink-0" />
                )}
                <h2 className="text-xs sm:text-sm font-bold truncate">
                  {mode === 'lens'
                    ? 'Point at Agro Bottle / Pack'
                    : mode === 'stock_in'
                    ? 'Scan Product QR / Barcode'
                    : 'Scan Products to Add to Bill'}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {mode === 'lens' && (
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-[38px] px-2.5 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center gap-1"
                    title="Upload from Gallery"
                  >
                    <ImageIcon className="w-3.5 h-3.5 app-primary-text" />
                    <span className="hidden sm:inline">Gallery</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={cameraActive ? stopCamera : () => startCamera(mode)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                    cameraActive ? 'bg-red-600 text-white' : 'app-primary-bg'
                  }`}
                >
                  {cameraActive ? (
                    <CameraOff className="w-3.5 h-3.5" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{cameraActive ? 'Stop' : 'Camera'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setScannerMinimized(true);
                  }}
                  className="min-h-[38px] min-w-[38px] rounded-xl app-surface-variant border app-border flex items-center justify-center app-text-muted"
                  aria-label="Minimize scanner"
                  title="Minimize camera viewfinder"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Compact Viewfinder (~25-29% screen height on mobile) */}
            {cameraActive && (
              <div className="relative rounded-2xl overflow-hidden bg-black border app-border h-[27dvh] min-h-[190px] max-h-[250px]">
                {mode === 'lens' ? (
                  <>
                    <video
                      ref={lensVideoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                    {/* Lens targeting reticle */}
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-44 h-32 rounded-2xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
                    </div>
                    <div className="absolute bottom-2.5 left-0 right-0 flex items-center justify-center gap-2 px-3">
                      <button
                        type="button"
                        onClick={handleCaptureLensFrame}
                        disabled={lensAnalyzing}
                        className="min-h-[42px] px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-lg flex items-center gap-2 active:scale-95 transition"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Identify Product</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div id="bhoomi-qr-reader" className="w-full h-full [&>video]:object-cover" />
                )}
              </div>
            )}

            {/* Quick Action Bar in Lens Mode when camera is off */}
            {mode === 'lens' && !cameraActive && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => startCamera('lens')}
                  className="min-h-[46px] px-3 rounded-xl app-primary-bg text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition"
                >
                  <Camera className="w-4 h-4" />
                  <span>Open Lens Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition"
                >
                  <ImageIcon className="w-4 h-4 app-primary-text" />
                  <span>Upload Pack Photo</span>
                </button>
              </div>
            )}

            {cameraError && (
              <div className="rounded-xl badge-warning p-3 text-xs font-medium">{cameraError}</div>
            )}
          </>
        )}

        {/* Mode-Aware Input Bar */}
        {mode === 'lens' ? (
          <form onSubmit={handleLensSearchSubmit} className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={lensSearchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setLensSearchQuery(next);
                  if (next.trim() && !isQrOrUrlPayload(next)) {
                    setScannerMinimized(true);
                  }
                }}
                placeholder="e.g. Coragen, Chlorantraniliprole, Syngenta"
                aria-label="Search Product or Chemical Name"
                className="w-full min-h-[46px] pl-10 pr-9 rounded-xl app-surface-variant border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
              {lensSearchQuery && (
                <button
                  type="button"
                  onClick={() => setLensSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg app-text-muted"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[46px] px-4 rounded-xl app-primary-bg font-bold text-xs sm:text-sm shrink-0"
            >
              Search
            </button>
          </form>
        ) : (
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
        )}
      </section>

      {/* Scroll Anchor for Immediate Results */}
      <div ref={resultPanelRef} className="scroll-mt-20 space-y-3.5">
        {lookupLoading && (
          <div className="rounded-2xl app-surface border app-border p-4 flex items-center gap-3">
            <Loader2 className="w-5 h-5 app-primary-text animate-spin shrink-0" />
            <div className="text-sm">
              <p className="font-bold">Extracting product details from scanned QR...</p>
              <p className="text-xs app-text-muted">Parsing GS1 link / web product metadata</p>
            </div>
          </div>
        )}

        {/* ============================================================
            MODE 2: PRODUCT LENS RESULTS & AVAILABILITY SPOTLIGHT
            ============================================================ */}
        {mode === 'lens' && hasLensResultOrSearch && (
          <div className="space-y-3.5">
            {lensAnalyzing && (
              <div className="rounded-2xl app-surface border-2 border-emerald-500/60 p-4 flex items-center gap-3">
                {lensPreviewUrl && (
                  <img
                    src={lensPreviewUrl}
                    alt="Captured pack"
                    className="w-14 h-14 rounded-xl object-cover border app-border shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 app-primary-text animate-spin shrink-0" />
                    <p className="text-sm font-extrabold">Identifying Product Pack...</p>
                  </div>
                  <p className="text-xs app-text-muted mt-0.5">
                    Fast 640px Gemini Vision scan · matching your shop inventory & same-chemical alternatives
                  </p>
                </div>
              </div>
            )}

            {lensError && (
              <div className="rounded-2xl badge-danger p-3.5 text-xs font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{lensError}</span>
              </div>
            )}

            {/* 1) HIGH-VISIBILITY AVAILABILITY SPOTLIGHT BANNER */}
            {!lensAnalyzing && lensMatchSummary && (
              <>
                {lensMatchSummary.spotlightStatus === 'exact_available' &&
                  lensMatchSummary.primaryMatch && (
                    <section className="rounded-[20px] bg-emerald-600 text-white p-4 space-y-3 shadow-md">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <BadgeCheck className="w-6 h-6 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">
                              Verified Shop Match
                            </p>
                            <h3 className="text-base font-extrabold leading-tight">
                              Available in Your Product List
                            </h3>
                            <p className="text-xs text-emerald-50 truncate mt-0.5">
                              {lensMatchSummary.primaryMatch.product.tradeName}
                              {lensMatchSummary.primaryMatch.product.company
                                ? ` · ${lensMatchSummary.primaryMatch.product.company}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="inline-block px-2.5 py-1 rounded-full bg-white text-emerald-800 text-xs font-extrabold font-mono-num">
                            {lensMatchSummary.totalExactUnitsInStock} in stock
                          </span>
                          <p className="text-sm font-extrabold font-mono-num mt-1">
                            {formatCurrency(lensMatchSummary.primaryMatch.product.sellingPrice)}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            addToCart(lensMatchSummary.primaryMatch!.product);
                            setMode('sale');
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-white text-emerald-800 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                        >
                          <ShoppingCart className="w-4 h-4" />
                          <span>Add to Bill</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openStockInForProduct(lensMatchSummary.primaryMatch!.product)
                          }
                          className="min-h-[44px] px-3 rounded-xl bg-emerald-700/80 border border-emerald-400/50 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                        >
                          <PackagePlus className="w-4 h-4" />
                          <span>Stock In</span>
                        </button>
                      </div>
                    </section>
                  )}

                {lensMatchSummary.spotlightStatus === 'exact_out_of_stock' &&
                  lensMatchSummary.primaryMatch && (
                    <section className="rounded-[20px] bg-amber-500/15 border-2 border-amber-500 p-4 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-amber-900 dark:text-amber-200">
                            In Your Product List (Out of Stock)
                          </h3>
                          <p className="text-xs app-text-muted truncate mt-0.5">
                            {lensMatchSummary.primaryMatch.product.tradeName} · 0 units left
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openStockInForProduct(lensMatchSummary.primaryMatch!.product)
                        }
                        className="min-h-[42px] px-3.5 rounded-xl bg-amber-600 text-white text-xs font-extrabold shrink-0 active:scale-95 transition"
                      >
                        Restock
                      </button>
                    </section>
                  )}

                {lensMatchSummary.spotlightStatus === 'alternatives_available' && (
                  <section className="rounded-[20px] bg-emerald-600/15 border-2 border-emerald-500 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <BadgeCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
                          {lensMatchSummary.availableAlternativeCount} Same-Chemical Alternative
                          {lensMatchSummary.availableAlternativeCount === 1 ? '' : 's'} Available
                        </h3>
                        <p className="text-xs app-text-muted mt-0.5">
                          Exact brand not in stock, but equivalent active chemical(s) are ready below.
                        </p>
                      </div>
                    </div>
                    {lensResult && (
                      <button
                        type="button"
                        onClick={() => openAddProductFromLens(lensResult)}
                        className="min-h-[40px] px-3 rounded-xl app-surface border border-emerald-500/60 text-emerald-800 dark:text-emerald-200 text-xs font-bold shrink-0"
                      >
                        + Add Brand
                      </button>
                    )}
                  </section>
                )}

                {lensMatchSummary.spotlightStatus === 'not_in_list' && (
                  <section className="rounded-[20px] bg-sky-500/10 border border-sky-500/50 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Info className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold">Not in Your Product List Yet</h3>
                        <p className="text-xs app-text-muted mt-0.5">
                          {lensResult
                            ? 'Tap Add to save this identified product directly to your shop inventory.'
                            : `No saved product matches "${activeLensQuery}".`}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddProductFromLens(lensResult, activeLensQuery)}
                      className="min-h-[42px] px-3.5 rounded-xl app-primary-bg text-xs font-extrabold flex items-center gap-1 shrink-0 active:scale-95 transition"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                    </button>
                  </section>
                )}
              </>
            )}

            {/* 2) IDENTIFIED PRODUCT LENS DETAILS CARD */}
            {!lensAnalyzing && lensResult && !activeLensQuery && (
              <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
                <div className="flex items-start gap-3">
                  {lensPreviewUrl && (
                    <img
                      src={lensPreviewUrl}
                      alt={lensResult.tradeName || 'Identified product'}
                      className="w-16 h-16 rounded-2xl object-cover border app-border shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="px-2 py-0.5 rounded-md badge-info text-[10px] font-bold">
                        {lensResult.category}
                      </span>
                      <span className="px-2 py-0.5 rounded-md app-surface-variant text-[10px] font-semibold">
                        {lensResult.confidence}
                      </span>
                      {lensFromCache && (
                        <span className="px-2 py-0.5 rounded-md badge-success text-[10px] font-bold">
                          Instant Cache
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-extrabold leading-tight">
                      {lensResult.tradeName || 'Unidentified Item'}
                      {lensResult.packSizeQuantity ? (
                        <span className="text-xs font-bold app-primary-text ml-1.5">
                          ({lensResult.packSizeQuantity})
                        </span>
                      ) : null}
                    </h3>
                    {lensResult.company && (
                      <p className="text-xs app-text-muted mt-0.5">{lensResult.company}</p>
                    )}
                  </div>
                </div>

                {!lensResult.isAgroProduct && (
                  <div className="rounded-xl badge-warning p-2.5 text-xs font-medium">
                    This photo may not be a standard agricultural product. Verify details before saving.
                  </div>
                )}

                <div className="rounded-2xl app-surface-variant p-3 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="col-span-2">
                    <span className="app-text-muted block text-[11px]">Chemical Composition</span>
                    <strong className="font-bold">{lensResult.chemicalComposition || '—'}</strong>
                  </div>
                  <div>
                    <span className="app-text-muted block text-[11px]">Dosage</span>
                    <strong className="font-mono-num">{lensResult.dosage || '—'}</strong>
                  </div>
                  <div>
                    <span className="app-text-muted block text-[11px]">MRP / Expiry</span>
                    <strong className="font-mono-num">
                      {lensResult.mrpPrice > 0 ? formatCurrency(lensResult.mrpPrice) : '—'}
                      {lensResult.expiryDate ? ` · ${lensResult.expiryDate}` : ''}
                    </strong>
                  </div>
                  {lensResult.targetCropsAndPests && (
                    <div className="col-span-2">
                      <span className="app-text-muted block text-[11px]">Target Crops & Pests</span>
                      <span className="font-medium">{lensResult.targetCropsAndPests}</span>
                    </div>
                  )}
                </div>

                {lensResult.keyHighlights.length > 0 && (
                  <ul className="space-y-1 text-xs app-text-muted list-disc pl-4">
                    {lensResult.keyHighlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => openAddProductFromLens(lensResult)}
                  className="w-full min-h-[48px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add to Product List</span>
                </button>
              </section>
            )}

            {/* 3) SORTED MATCHING STORED INVENTORY CARDS (Available First!) */}
            {!lensAnalyzing && lensMatchSummary && lensMatchSummary.matches.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider app-text-muted">
                    Matching Shop Inventory ({lensMatchSummary.matches.length})
                  </h3>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Available shown first
                  </span>
                </div>
                <div className="space-y-2.5">
                  {lensMatchSummary.matches.map((item) => renderLensMatchCard(item))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Product Lens Empty Helper */}
        {mode === 'lens' && !hasLensResultOrSearch && (
          <section className="rounded-[20px] app-surface border app-border p-4 text-xs app-text-muted space-y-1.5">
            <p className="font-bold text-sm text-[var(--text)] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 app-primary-text" />
              Fast AI Product Lens & Chemical Matcher
            </p>
            <p className="leading-relaxed">
              Snap any agrochemical bottle, pouch, or seed pack — or type a brand or technical name above (e.g. <strong>Coragen</strong>, <strong>Chlorantraniliprole</strong>, <strong>Syngenta</strong>) — to instantly see if it or a same-chemical alternative is available in your shop.
            </p>
          </section>
        )}

        {/* ============================================================
            MODE 1: STOCK IN / ADD (With Green Highlight When Available!)
            ============================================================ */}
        {mode === 'stock_in' && matchedProduct && (
          <section
            className={`rounded-[20px] p-4 space-y-4 ${
              matchedProduct.stockQuantity > 0
                ? 'border-2 border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/25'
                : 'app-surface border app-border'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {matchedProduct.stockQuantity > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold">
                      ✓ AVAILABLE IN LIST
                    </span>
                  ) : (
                    <span className="badge-warning px-2 py-0.5 rounded text-[11px] font-bold">
                      Matched (Out of Stock)
                    </span>
                  )}
                </div>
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
                className="min-h-[40px] px-3 rounded-xl app-surface border app-border text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <QrCode className="w-4 h-4 app-primary-text" />
                <span>QR Label</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl app-surface border app-border p-3">
                <p className="text-xs app-text-muted">Live Stock</p>
                <p className="text-xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
                  {matchedProduct.stockQuantity}
                </p>
              </div>
              <div className="rounded-xl app-surface border app-border p-3">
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
                        : 'app-surface app-border'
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
                  className="min-h-[46px] px-3.5 rounded-xl app-surface border app-border text-sm font-mono-num"
                />
                <input
                  type="text"
                  value={stockNote}
                  onChange={(e) => setStockNote(e.target.value)}
                  placeholder="Batch / invoice note (optional)"
                  className="min-h-[46px] px-3.5 rounded-xl app-surface border app-border text-sm"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmStockIn}
              disabled={stockSubmitting}
              className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {stockSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>{stockSubmitting ? 'Updating Live Stock...' : `Add +${stockQty} to Stock`}</span>
            </button>
          </section>
        )}

        {/* ============================================================
            MODE 3: CUSTOMER SALE BILL (Atomic Firestore Transaction)
            ============================================================ */}
        {mode === 'sale' && (
          <section className="space-y-3.5">
            <div className="rounded-[20px] app-surface border app-border p-4 space-y-2">
              <label className="block text-xs font-bold app-text-muted">Customer for Bill</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-semibold"
              >
                <option value="walk-in">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.village ? `(${c.village})` : ''}{' '}
                    {c.phoneNumber ? `· ${c.phoneNumber}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Pick Products */}
            <div className="rounded-[20px] app-surface border app-border p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quickPickQuery}
                  onChange={(e) => setQuickPickQuery(e.target.value)}
                  placeholder="Or search shop product to add to bill..."
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl app-surface-variant border app-border text-sm"
                />
              </div>
              {filteredQuickPick.length === 0 ? (
                <p className="text-xs app-text-muted text-center py-2">
                  No products in inventory yet. Add products first or scan a new pack in Product Lens / Stock In.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-2">
                  {filteredQuickPick.map((p) => {
                    const outOfStock = p.stockQuantity <= 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(p)}
                        className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          outOfStock
                            ? 'bg-red-50/50 dark:bg-red-950/20 border-red-300/60 opacity-65 cursor-not-allowed'
                            : 'app-surface-variant app-border active:scale-[0.98]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{p.tradeName}</p>
                          <p className="text-[11px] app-text-muted font-mono-num">
                            {formatCurrency(p.sellingPrice)} ·{' '}
                            <span className={outOfStock ? 'text-red-600 font-bold' : ''}>
                              {outOfStock ? 'Out of Stock' : `Stock ${p.stockQuantity}`}
                            </span>
                          </p>
                        </div>
                        <Plus className="w-4 h-4 app-primary-text shrink-0" />
                      </button>
                    );
                  })}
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
                    {cartRows.map(({ product, quantity, lineTotal }) => {
                      const exceedsStock = quantity > product.stockQuantity;
                      return (
                        <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold truncate">{product.tradeName}</p>
                            <p className="text-xs app-text-muted truncate">
                              {formatCurrency(product.sellingPrice)} each · {product.dosage || 'No dosage'} ·{' '}
                              <span className={exceedsStock ? 'text-red-600 font-bold' : ''}>
                                Live Avail: {product.stockQuantity}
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
                                      c.productId === product.id
                                        ? { ...c, quantity: c.quantity - 1 }
                                        : c
                                    )
                                    .filter((c) => c.quantity > 0)
                                )
                              }
                              className="w-9 h-9 rounded-lg app-surface-variant border app-border flex items-center justify-center"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center font-mono-num font-bold text-sm">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCart((prev) =>
                                  prev.map((c) =>
                                    c.productId === product.id
                                      ? {
                                          ...c,
                                          quantity: Math.min(product.stockQuantity, c.quantity + 1),
                                        }
                                      : c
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
                              onClick={() =>
                                setCart((prev) => prev.filter((c) => c.productId !== product.id))
                              }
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
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t app-border flex items-center justify-between">
                    <span className="text-sm font-bold">Grand Total</span>
                    <span className="text-xl font-extrabold font-mono-num app-primary-text">
                      {formatCurrency(grandTotal)}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={checkingOut}
                    onClick={handleCompleteSale}
                    className="w-full min-h-[52px] rounded-2xl app-primary-bg font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {checkingOut ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5" />
                    )}
                    <span>
                      {checkingOut
                        ? 'Verifying Live Stock & Deducting...'
                        : 'Complete Sale & Deduct Stock'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Save Scanned / Product Lens Product Modal */}
      <ModalSheet
        open={newProdModalOpen}
        onClose={() => {
          setNewProdModalOpen(false);
          setLinkMode(false);
        }}
        title={linkMode ? 'Link to Existing Product' : 'Add to Product List'}
        subtitle={
          linkMode
            ? `Bind barcode "${draftProduct.barcode}" to an existing shop product`
            : 'Pre-filled from scan — review & save in 1 tap'
        }
      >
        {!linkMode ? (
          <form onSubmit={handleSaveScannedProduct} className="space-y-3">
            {products.length > 0 && draftProduct.barcode && (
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
                maxLength={140}
                value={draftProduct.tradeName}
                onChange={(e) => setDraftProduct({ ...draftProduct, tradeName: e.target.value })}
                placeholder="e.g. Coragen 150 ml, Amistar Top"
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
                    <span className="font-mono-num font-bold shrink-0">
                      {formatCurrency(item.total)}
                    </span>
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
