import React, { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

export interface SuggestionOption {
  value: string;
  label?: string;
  subtitle?: string;
  badge?: string;
  meta?: unknown;
}

interface SuggestionInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelectOption?: (option: SuggestionOption) => void;
  suggestions: SuggestionOption[];
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
  leftIcon?: React.ReactNode;
  clearable?: boolean;
  multiSeparator?: '+' | ',';
  maxSuggestions?: number;
  showOnFocusEmpty?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  ariaLabel?: string;
}

export const SuggestionInput: React.FC<SuggestionInputProps> = ({
  value,
  onChange,
  onSelectOption,
  suggestions,
  placeholder,
  required,
  autoFocus,
  className = '',
  inputClassName = 'w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm',
  leftIcon,
  clearable = false,
  multiSeparator,
  maxSuggestions = 8,
  showOnFocusEmpty = true,
  onKeyDown,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const blurTimerRef = useRef<number | null>(null);

  // Determine the active token being typed (supports multi-item fields separated by '+' or ',')
  const activeQuery = useMemo(() => {
    if (!multiSeparator) return value.trim().toLowerCase();
    const parts = value.split(multiSeparator);
    return (parts[parts.length - 1] ?? '').trim().toLowerCase();
  }, [value, multiSeparator]);

  const filtered = useMemo(() => {
    if (!open) return [];
    if (!activeQuery && !showOnFocusEmpty) return [];

    const seen = new Set<string>();
    const prefixMatches: SuggestionOption[] = [];
    const containsMatches: SuggestionOption[] = [];

    for (const item of suggestions) {
      const key = item.value.trim().toLowerCase();
      if (!key || seen.has(key)) continue;

      const labelLower = (item.label || item.value).toLowerCase();
      const subLower = (item.subtitle || '').toLowerCase();
      const badgeLower = (item.badge || '').toLowerCase();

      if (!activeQuery) {
        seen.add(key);
        prefixMatches.push(item);
        if (prefixMatches.length >= maxSuggestions) break;
        continue;
      }

      if (key === activeQuery && !multiSeparator) {
        // Already exact match — skip cluttering dropdown unless there are richer sub-options
        continue;
      }

      if (key.startsWith(activeQuery) || labelLower.startsWith(activeQuery)) {
        seen.add(key);
        prefixMatches.push(item);
      } else if (
        key.includes(activeQuery) ||
        labelLower.includes(activeQuery) ||
        subLower.includes(activeQuery) ||
        badgeLower.includes(activeQuery)
      ) {
        seen.add(key);
        containsMatches.push(item);
      }
    }

    return [...prefixMatches, ...containsMatches].slice(0, maxSuggestions);
  }, [open, activeQuery, showOnFocusEmpty, suggestions, maxSuggestions, multiSeparator]);

  const handleSelect = (opt: SuggestionOption) => {
    let nextValue = opt.value;
    if (multiSeparator) {
      const parts = value.split(multiSeparator);
      parts[parts.length - 1] = opt.value;
      const cleaned = parts.map((p) => p.trim()).filter(Boolean);
      const joiner = multiSeparator === '+' ? ' + ' : ', ';
      nextValue = cleaned.join(joiner);
    }
    onChange(nextValue);
    onSelectOption?.(opt);
    setOpen(false);
  };

  return (
    <div className={`relative ${className}`}>
      {leftIcon && (
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center">
          {leftIcon}
        </span>
      )}
      <input
        type="text"
        required={required}
        autoFocus={autoFocus}
        autoComplete="off"
        value={value}
        aria-label={ariaLabel}
        onFocus={() => {
          if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
          setOpen(true);
        }}
        onBlur={() => {
          blurTimerRef.current = window.setTimeout(() => setOpen(false), 160);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
          }
          onKeyDown?.(e);
        }}
        placeholder={placeholder}
        className={`${inputClassName} ${leftIcon ? 'pl-10' : ''} ${clearable && value ? 'pr-9' : ''}`}
      />
      {clearable && value && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('');
            setOpen(false);
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl app-text-muted"
          aria-label="Clear input"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {open && filtered.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 z-50 max-h-60 overflow-y-auto rounded-2xl app-surface border app-border shadow-xl divide-y divide-[var(--outline)]/40"
        >
          {filtered.map((opt) => (
            <button
              key={`${opt.value}-${opt.subtitle || ''}`}
              type="button"
              role="option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(opt)}
              className="w-full min-h-[44px] px-3.5 py-2 text-left flex items-center justify-between gap-2 hover:bg-[var(--surface-variant)] active:bg-[var(--surface-variant)] transition"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{opt.label || opt.value}</p>
                {opt.subtitle && (
                  <p className="text-[11px] app-text-muted truncate">{opt.subtitle}</p>
                )}
              </div>
              {opt.badge && (
                <span className="px-2 py-0.5 rounded-md app-surface-variant border app-border text-[10px] font-bold shrink-0">
                  {opt.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
