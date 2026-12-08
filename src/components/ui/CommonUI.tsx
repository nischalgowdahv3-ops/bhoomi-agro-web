import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Info, Printer, QrCode, Share2, TriangleAlert, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useApp } from '../../context/AppContext';
import { formatCurrency, type Product } from '../../types/models';

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
}> = ({ title, subtitle, onBack, rightAction }) => {
  return (
    <div className="flex items-center justify-between gap-3 mb-5">
      <div className="flex items-center gap-3 min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl app-surface border app-border active:scale-95 transition shrink-0"
            aria-label="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">{title}</h1>
          {subtitle && <p className="text-xs sm:text-sm app-text-muted truncate">{subtitle}</p>}
        </div>
      </div>
      {rightAction && <div className="shrink-0">{rightAction}</div>}
    </div>
  );
};

export const ModalSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidth = 'max-w-lg' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl app-surface border app-border shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1.5 rounded-full bg-current opacity-20" />
        </div>
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b app-border shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-bold truncate">{title}</h2>
            {subtitle && <p className="text-xs app-text-muted truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl app-surface-variant hover:opacity-80 shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 pb-safe">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmLabel = 'Delete', danger = true, onConfirm, onCancel }) => {
  return (
    <ModalSheet open={open} onClose={onCancel} title={title} maxWidth="max-w-sm">
      <p className="text-sm app-text-muted mb-5 leading-relaxed">{message}</p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 min-h-[48px] rounded-2xl app-surface-variant border app-border font-semibold text-sm"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`flex-1 min-h-[48px] rounded-2xl font-semibold text-sm ${
            danger ? 'bg-red-600 text-white' : 'app-primary-bg'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalSheet>
  );
};

export const EmptyStateCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="rounded-2xl app-surface border app-border p-8 text-center flex flex-col items-center">
    <div className="w-14 h-14 rounded-2xl app-surface-variant flex items-center justify-center app-primary-text mb-3">
      {icon}
    </div>
    <h3 className="text-base font-bold mb-1">{title}</h3>
    <p className="text-sm app-text-muted max-w-sm mb-4">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="min-h-[48px] px-5 rounded-2xl app-primary-bg font-semibold text-sm active:scale-[0.98] transition"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-md pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => dismissToast(t.id)}
          className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-sm font-medium cursor-pointer ${
            t.variant === 'error'
              ? 'badge-danger border-red-300'
              : t.variant === 'info'
              ? 'badge-info border-blue-300'
              : 'badge-success border-emerald-300'
          }`}
        >
          {t.variant === 'error' ? (
            <TriangleAlert className="w-4 h-4 shrink-0" />
          ) : t.variant === 'info' ? (
            <Info className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{t.message}</span>
        </div>
      ))}
    </div>
  );
};

export const ProductQrLabelModal: React.FC<{
  product: Product | null;
  onClose: () => void;
}> = ({ product, onClose }) => {
  const { shopProfile, showToast } = useApp();
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    if (!product) return;
    const payload = JSON.stringify({
      bhoomi: 1,
      id: product.id,
      barcode: product.barcode || product.id,
      tradeName: product.tradeName,
      company: product.company,
      category: product.category,
      chemicalComposition: product.chemicalComposition,
      dosage: product.dosage,
      sellingPrice: product.sellingPrice,
      expiryDate: product.expiryDate,
    });
    QRCode.toDataURL(payload, { width: 280, margin: 2 }).then(setQrUrl).catch(() => setQrUrl(''));
  }, [product]);

  if (!product) return null;

  const handleShare = async () => {
    const summary = `${shopProfile.shopName}\n${product.tradeName} (${product.company || product.category})\nComposition: ${product.chemicalComposition || '-'}\nDosage: ${product.dosage || '-'}\nPrice: ${formatCurrency(product.sellingPrice)}\nBarcode: ${product.barcode || product.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.tradeName, text: summary });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Product label details copied');
    } catch {
      showToast('Ready to print label', 'info');
    }
  };

  return (
    <ModalSheet open={!!product} onClose={onClose} title="Product QR Label" subtitle={product.tradeName} maxWidth="max-w-sm">
      <div id="bhoomi-print-area" className="rounded-2xl bg-white text-slate-900 border border-slate-200 p-5 text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{shopProfile.shopName}</p>
        <h3 className="text-lg font-extrabold mt-0.5">{product.tradeName}</h3>
        {product.company && <p className="text-xs text-slate-600">{product.company} · {product.category}</p>}
        <div className="my-4 flex justify-center">
          {qrUrl ? (
            <img src={qrUrl} alt={`QR Code for ${product.tradeName}`} className="w-52 h-52 rounded-xl border border-slate-100" />
          ) : (
            <div className="w-52 h-52 rounded-xl bg-slate-100 flex items-center justify-center">
              <QrCode className="w-10 h-10 text-slate-400" />
            </div>
          )}
        </div>
        <div className="text-xs text-slate-700 space-y-1">
          {product.chemicalComposition && <p className="font-medium">{product.chemicalComposition}</p>}
          <p className="font-mono-num font-bold text-base text-slate-900">
            MRP {formatCurrency(product.sellingPrice)}
            {product.dosage ? ` · ${product.dosage}` : ''}
          </p>
          {product.expiryDate && <p className="text-slate-500">Exp: {product.expiryDate}</p>}
          <p className="font-mono-num text-[11px] text-slate-500 truncate">Code: {product.barcode || product.id}</p>
        </div>
      </div>

      <div className="flex gap-3 mt-4">
        <button
          type="button"
          onClick={handleShare}
          className="flex-1 min-h-[48px] rounded-2xl app-surface-variant border app-border font-semibold text-sm flex items-center justify-center gap-2"
        >
          <Share2 className="w-4 h-4" />
          <span>Share</span>
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex-1 min-h-[48px] rounded-2xl app-primary-bg font-semibold text-sm flex items-center justify-center gap-2"
        >
          <Printer className="w-4 h-4" />
          <span>Print Label</span>
        </button>
      </div>
    </ModalSheet>
  );
};
