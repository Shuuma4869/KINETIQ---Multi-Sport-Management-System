import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, ChevronDown, RotateCcw, Search, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { MOTION_TIMING, prefersReducedMotion } from '../motion/presets';
import { Button, Dialog } from './Primitives';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
}

export interface SelectFieldProps {
  value: string;
  onChange: (nextValue: string) => void;
  options: SelectOption[];
  label?: string;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  triggerClassName?: string;
  ariaLabel?: string;
  id?: string;
  allowClosedTypeahead?: boolean;
}

export const SelectField: React.FC<SelectFieldProps> = ({
  value,
  onChange,
  options,
  label,
  placeholder = 'Chọn...',
  error,
  disabled = false,
  searchable,
  searchPlaceholder = 'Tìm nhanh...',
  emptyText = 'Không có lựa chọn phù hợp',
  className = 'w-full',
  triggerClassName = '',
  ariaLabel,
  id,
  allowClosedTypeahead = false,
}) => {
  const reactId = useId();
  const fieldId = id ?? `selfield_${reactId}`;
  const listboxId = `${fieldId}_listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
    maxHeight: number;
  }>({ top: 0, left: 0, width: 220, openUpward: false, maxHeight: 280 });

  const reduced = prefersReducedMotion();
  const useSearch = searchable ?? options.length >= 8;

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.description?.toLowerCase().includes(q) ?? false) ||
        (o.badge?.toLowerCase().includes(q) ?? false),
    );
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(320, (openUpward ? spaceAbove : spaceBelow) - 8));
    const width = Math.max(rect.width, 200);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    setCoords({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left: Math.min(Math.max(8, rect.left), maxLeft),
      width,
      openUpward,
      maxHeight,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const onResizeOrScroll = () => updatePosition();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open]);

  const openMenu = () => {
    setQuery('');
    const selIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightIdx(selIdx >= 0 ? selIdx : options.findIndex((o) => !o.disabled));
    setOpen(true);
  };

  const closeMenu = () => {
    setOpen(false);
    setQuery('');
  };

  useEffect(() => {
    if (!open) return;
    if (useSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open, useSearch]);

  useEffect(() => {
    if (!open) return;
    const onDocPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      closeMenu();
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeMenu();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocPointer);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      document.removeEventListener('mousedown', onDocPointer);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [open]);

  const commitOption = (opt: SelectOption) => {
    if (opt.disabled) return;
    if (opt.value !== value) {
      soundEngine.play('ui.toggle');
      onChange(opt.value);
    } else {
      soundEngine.play('ui.tap');
    }
    closeMenu();
    triggerRef.current?.focus();
  };

  const moveHighlight = (delta: 1 | -1) => {
    if (filteredOptions.length === 0) return;
    let idx = highlightIdx;
    for (let step = 0; step < filteredOptions.length; step++) {
      idx = (idx + delta + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[idx].disabled) {
        setHighlightIdx(idx);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        soundEngine.play('ui.tap');
        openMenu();
      } else if (allowClosedTypeahead && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ch = e.key.toLowerCase();
        const found = options.find((o) => !o.disabled && o.label.toLowerCase().startsWith(ch));
        if (found) {
          onChange(found.value);
          soundEngine.play('ui.toggle');
        }
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      const first = filteredOptions.findIndex((o) => !o.disabled);
      if (first >= 0) setHighlightIdx(first);
    } else if (e.key === 'End') {
      e.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i--) {
        if (!filteredOptions[i].disabled) {
          setHighlightIdx(i);
          break;
        }
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const opt = filteredOptions[highlightIdx];
      if (opt && !opt.disabled) commitOption(opt);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className={`flex flex-col gap-1.5 ${className}`} onKeyDown={handleKeyDown}>
      {label && (
        <label htmlFor={fieldId} className="text-xs sm:text-[13px] font-semibold text-[#17181C]">
          {label}
        </label>
      )}
      <button
        ref={triggerRef}
        id={fieldId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel ?? label ?? placeholder}
        aria-invalid={Boolean(error)}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          soundEngine.play('ui.tap');
          if (open) closeMenu();
          else openMenu();
        }}
        className={`h-11 w-full px-3.5 rounded-[10px] border bg-white text-left text-sm text-[#17181C] flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17181C]/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          error
            ? 'border-[#B42318]'
            : open
              ? 'border-[#17181C] ring-2 ring-[#17181C]/10'
              : 'border-[#E2E4E8] hover:border-[#C7CAD1]'
        } ${triggerClassName}`}
      >
        <span className={`truncate ${selectedOption ? 'text-[#17181C] font-medium' : 'text-[#5C616B]'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#686D76] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#17181C]' : ''
          }`}
        />
      </button>
      {error && <span className="text-xs text-[#B42318]">{error}</span>}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel ?? label ?? placeholder}
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: coords.openUpward ? 6 : -6, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: coords.openUpward ? 4 : -4, scale: 0.985 }}
                transition={{ duration: reduced ? 0 : MOTION_TIMING.pressSec, ease: MOTION_TIMING.easeStandard }}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  left: coords.left,
                  width: coords.width,
                  transform: coords.openUpward ? 'translateY(-100%)' : undefined,
                  zIndex: 90,
                }}
                className="bg-white border border-[#E2E4E8] rounded-[12px] shadow-[0_18px_40px_rgba(23,24,28,0.14)] overflow-hidden"
              >
                {useSearch && (
                  <div className="p-2 border-b border-[#E9EAEE] bg-[#F7F8FA]">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#5C616B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setHighlightIdx(0);
                        }}
                        placeholder={searchPlaceholder}
                        className="w-full h-9 pl-8 pr-7 rounded-[8px] border border-[#E2E4E8] bg-white text-xs text-[#17181C] placeholder:text-[#5C616B] focus:outline-none focus:border-[#17181C]"
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={() => setQuery('')}
                          aria-label="Clear filter"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#858A93] hover:text-[#17181C] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="overflow-y-auto py-1.5 px-1.5" style={{ maxHeight: coords.maxHeight }}>
                  {filteredOptions.length === 0 ? (
                    <p className="py-5 px-3 text-center text-xs text-[#686D76]">{emptyText}</p>
                  ) : (
                    filteredOptions.map((opt, idx) => {
                      const isSelected = opt.value === value;
                      const isHighlighted = idx === highlightIdx;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseEnter={() => setHighlightIdx(idx)}
                          onClick={() => commitOption(opt)}
                          className={`w-full px-3 py-2 rounded-[8px] text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            isSelected
                              ? 'bg-[#FFF7D6] text-[#17181C] font-semibold'
                              : isHighlighted
                                ? 'bg-[#F7F8FA] text-[#17181C]'
                                : 'text-[#25272C] hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-[13px] truncate">{opt.label}</p>
                            {opt.description && (
                              <p className="text-[11px] text-[#686D76] truncate mt-0.5">{opt.description}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {opt.badge && (
                              <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-[#E9EAEE] text-[#494D56]">
                                {opt.badge}
                              </span>
                            )}
                            {isSelected && <Check className="w-3.5 h-3.5 text-[#17181C]" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
};

// =========================================================================
// UNIFIED WORKSPACE FILTER BAR
// =========================================================================
export const FilterBar: React.FC<{
  children: React.ReactNode;
  resultText?: string;
  activeFilterCount?: number;
  onResetFilters?: () => void;
  resetLabel?: string;
  rightSlot?: React.ReactNode;
  className?: string;
}> = ({
  children,
  resultText,
  activeFilterCount = 0,
  onResetFilters,
  resetLabel = 'Đặt lại',
  rightSlot,
  className = '',
}) => (
  <div
    className={`p-3.5 sm:p-4 rounded-[14px] bg-white border border-[#E2E4E8] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${className}`}
  >
    <div className="flex flex-wrap xl:flex-nowrap items-center gap-2.5 flex-1 min-w-0">{children}</div>
    {(resultText || activeFilterCount > 0 || rightSlot) && (
      <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2.5 shrink-0">
        {resultText && (
          <span className="font-mono-tabular text-xs font-medium text-[#686D76] whitespace-nowrap">
            {resultText}
          </span>
        )}
        {activeFilterCount > 0 && onResetFilters && (
          <Button size="sm" variant="ghost" onClick={onResetFilters}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {resetLabel} ({activeFilterCount})
            </span>
          </Button>
        )}
        {rightSlot}
      </div>
    )}
  </div>
);

// =========================================================================
// UNIFIED WORKSPACE PAGE HEADER
// =========================================================================
export const PageHeader: React.FC<{
  overline?: string;
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ overline, title, subtitle, meta, actions }) => (
  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
    <div className="space-y-1.5 min-w-0">
      {overline && (
        <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#686D76]">{overline}</p>
      )}
      <h1 className="font-display font-extrabold kinetiq-page-title text-[#17181C] leading-tight">
        {title}
      </h1>
      {subtitle && <p className="text-sm text-[#686D76] max-w-3xl">{subtitle}</p>}
      {meta && <div className="pt-1 flex flex-wrap items-center gap-2">{meta}</div>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
  </div>
);

// =========================================================================
// REUSABLE CONFIRMATION DIALOG
// =========================================================================
export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  subtitle?: string;
  description: string;
  consequences?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'carbon' | 'solar';
  busy?: boolean;
  confirmDisabled?: boolean;
  children?: React.ReactNode;
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  subtitle,
  description,
  consequences,
  confirmLabel,
  cancelLabel = 'Hủy',
  variant = 'danger',
  busy = false,
  confirmDisabled = false,
  children,
}) => (
  <Dialog open={open} onClose={onClose} title={title} subtitle={subtitle}>
    <div className="space-y-4">
      <div className="p-3.5 rounded-[12px] bg-[#FFF7D6] border border-[#F5B700]/60 flex items-start gap-2.5 text-xs sm:text-sm text-[#17181C]">
        <AlertTriangle className="w-4 h-4 text-[#A16207] shrink-0 mt-0.5" />
        <p className="leading-relaxed">{description}</p>
      </div>
      {consequences && consequences.length > 0 && (
        <ul className="space-y-1.5 text-xs text-[#494D56] pl-1">
          {consequences.map((c, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="font-mono-tabular text-[#17181C] font-bold">•</span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
      )}
      {children}
      <div className="flex justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button type="button" variant={variant} onClick={onConfirm} disabled={busy || confirmDisabled}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  </Dialog>
);
