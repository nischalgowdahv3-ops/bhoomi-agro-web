import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-2 rounded-xl border app-border app-surface-variant font-medium transition active:scale-[0.98] whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[40px] px-3 text-xs' : 'min-h-[48px] px-4 text-sm w-full'
        }`}
      >
        {isInstallable ? <Download className="w-4 h-4 app-primary-text" /> : <Smartphone className="w-4 h-4 app-primary-text" />}
        <span>{isIOS ? 'Add to iPhone Home Screen' : isInstallable ? 'Install App' : 'Install on Phone'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl app-surface border app-border p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold">Install Bhoomi Agro Traders</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:opacity-75"
                aria-label="Close install guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm app-text-muted mb-4">
              Install this web app on your iPhone or Android home screen for full-screen standalone access and offline inventory tracking.
            </p>
            <div className="space-y-3 text-sm">
              <div className="rounded-2xl app-surface-variant p-3.5">
                <p className="font-semibold mb-1">iPhone / iPad (Safari)</p>
                <p className="app-text-muted leading-relaxed">
                  1. Tap the <Share className="inline w-4 h-4 mx-0.5 align-text-bottom" /> <strong>Share</strong> icon in Safari&apos;s toolbar.<br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                  3. Tap <strong>Add</strong> in the top-right corner.
                </p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3.5">
                <p className="font-semibold mb-1">Android (Chrome)</p>
                <p className="app-text-muted leading-relaxed">
                  Open the browser menu (⋮) and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[48px] rounded-2xl app-primary-bg font-semibold text-sm"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl badge-warning px-3.5 py-2 text-xs font-semibold shadow-md border border-amber-300/60">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Local shop database active</span>
    </div>
  );
};
