import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { create } from 'zustand';
import { Locale } from '../../domains/shared/types';
import { soundEngine } from '../audio/soundEngine';
import { translateStatus } from '../i18n/translations';
import { MOTION_TIMING, prefersReducedMotion } from '../motion/presets';

// =========================================================================
// BUTTON
// =========================================================================
export type ButtonVariant = 'solar' | 'carbon' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  silent?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'carbon',
  size = 'md',
  silent = false,
  className = '',
  onClick,
  children,
  ...rest
}) => {
  const variantCls: Record<ButtonVariant, string> = {
    solar:
      'bg-[#FFD43B] hover:bg-[#F5B700] active:bg-[#E9AE00] text-[#17181C] font-semibold border border-[#E9AE00]/30',
    carbon:
      'bg-[#17181C] hover:bg-[#25272C] active:bg-[#111216] text-white font-medium border border-[#17181C]',
    outline:
      'bg-white hover:bg-[#F0F1F3] active:bg-[#E9EAEE] text-[#17181C] font-medium border border-[#E2E4E8]',
    ghost:
      'bg-transparent hover:bg-[#F0F1F3] text-[#17181C] font-medium border border-transparent',
    danger:
      'bg-[#B42318] hover:bg-[#991B1B] text-white font-medium border border-[#B42318]',
  };

  const sizeCls: Record<ButtonSize, string> = {
    sm: 'h-9 sm:h-10 px-3.5 text-xs sm:text-[13px] rounded-[10px] gap-1.5',
    md: 'h-11 px-4 sm:px-5 text-sm rounded-[10px] gap-2',
    lg: 'h-12 sm:h-13 px-6 sm:px-7 text-sm sm:text-base rounded-[12px] gap-2.5',
  };

  return (
    <button
      {...rest}
      onClick={(e) => {
        if (!silent && !rest.disabled) soundEngine.play('ui.tap');
        onClick?.(e);
      }}
      className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${variantCls[variant]} ${sizeCls[size]} ${className}`}
    >
      {children}
    </button>
  );
};

// =========================================================================
// SURFACE / CARD
// =========================================================================
export const Surface: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`bg-white border border-[#E2E4E8] rounded-[14px] ${className}`}
  >
    {children}
  </div>
);

// =========================================================================
// INPUT, SELECT & SEARCHFIELD
// =========================================================================
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  hint,
  id,
  className = '',
  ...rest
}) => {
  const reactId = React.useId();
  const inputId = id ?? `inp_${reactId}`;
  const errId = error ? `${inputId}_err` : undefined;
  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label && (
        <label htmlFor={inputId} className="text-xs sm:text-[13px] font-semibold text-[#17181C]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={errId}
        {...rest}
        className={`h-11 px-3.5 rounded-[10px] border bg-white text-sm sm:text-[15px] text-[#17181C] placeholder:text-[#5C616B] transition-colors focus:border-[#17181C] ${
          error ? 'border-[#B42318]' : 'border-[#E2E4E8]'
        } ${className}`}
      />
      {hint && !error && <span className="text-[11px] text-[#686D76]">{hint}</span>}
      {error && (
        <span id={errId} className="text-xs text-[#B42318]">
          {error}
        </span>
      )}
    </div>
  );
};

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  wrapperClassName?: string;
}

export const Select: React.FC<SelectProps> = ({
  label,
  error,
  id,
  className = '',
  wrapperClassName,
  children,
  ...rest
}) => {
  const reactId = React.useId();
  const selectId = id ?? `sel_${reactId}`;
  const errId = error ? `${selectId}_err` : undefined;
  const hasExplicitWidth = /\bw-/.test(className);
  const resolvedWrapper = wrapperClassName ?? (hasExplicitWidth && !label ? 'flex flex-col gap-1.5 shrink-0' : 'flex flex-col gap-1.5 w-full');
  return (
    <div className={resolvedWrapper}>
      {label && (
        <label htmlFor={selectId} className="text-xs sm:text-[13px] font-semibold text-[#17181C]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={Boolean(error)}
        aria-describedby={errId}
        {...rest}
        className={`h-11 px-3.5 rounded-[10px] border bg-white text-sm sm:text-[15px] text-[#17181C] transition-colors focus:border-[#17181C] cursor-pointer ${
          error ? 'border-[#B42318]' : 'border-[#E2E4E8]'
        } ${className}`}
      >
        {children}
      </select>
      {error && (
        <span id={errId} className="text-xs text-[#B42318]">
          {error}
        </span>
      )}
    </div>
  );
};

export const SearchField: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}> = ({ value, onChange, placeholder, className = '' }) => (
  <div className={`relative flex items-center ${className}`}>
    <Search className="w-4 h-4 text-[#5C616B] absolute left-3.5 pointer-events-none" />
    <input
      type="search"
      aria-label={placeholder ?? 'Search'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full h-11 pl-10 pr-9 rounded-[10px] border border-[#E2E4E8] bg-white text-sm sm:text-[15px] text-[#17181C] placeholder:text-[#5C616B] focus:border-[#17181C]"
    />
    {value.length > 0 && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Clear search"
        className="absolute right-2.5 w-6 h-6 rounded-full hover:bg-[#F0F1F3] flex items-center justify-center text-[#5C616B] hover:text-[#17181C] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    )}
  </div>
);

// =========================================================================
// SEMANTIC STATUS INDICATOR (never color-only, never pulsing dot)
// =========================================================================
export const StatusBadge: React.FC<{
  status: string;
  locale: Locale;
  className?: string;
}> = ({ status, locale, className = '' }) => {
  const label = translateStatus(status, locale);
  let palette = 'bg-[#F0F1F3] text-[#17181C] border-[#E2E4E8]';

  if (
    ['ACTIVE', 'CONFIRMED', 'ATTENDED', 'PRESENT', 'SUCCEEDED', 'PAID', 'OPERATIONAL', 'PUBLISHED', 'CONVERTED', 'ACCEPTED', 'RESOLVED', 'ISSUED', 'RESERVED', 'AUTO_REASSIGNED'].includes(
      status,
    )
  ) {
    palette = 'bg-[#E8F5EB] text-[#15803D] border-[#15803D]/20';
  } else if (
    ['PENDING_PAYMENT', 'SCHEDULED', 'FROZEN', 'WAITING', 'OFFERED', 'UNDER_MAINTENANCE', 'TRIAL_SCHEDULED', 'TRIAL_COMPLETED', 'PARTIALLY_REFUNDED', 'IN_PROGRESS', 'PENDING_MANAGER_DECISION', 'ARRIVED', 'REQUESTED', 'PAUSED', 'PARTIALLY_USED', 'UNACTIVATED', 'RESCHEDULED'].includes(
      status,
    )
  ) {
    palette = 'bg-[#FFF4D5] text-[#8F5400] border-[#A16207]/25';
  } else if (
    ['EXPIRED', 'TERMINATED', 'CANCELLED', 'CANCELLED_LATE', 'CANCELLED_BY_CENTER', 'NO_SHOW', 'FAILED', 'VOID', 'OUT_OF_SERVICE', 'SUSPENDED', 'RETIRED', 'ABSENT', 'REVOKED'].includes(
      status,
    )
  ) {
    palette = 'bg-[#FDECE9] text-[#B42318] border-[#B42318]/20';
  } else if (['NEW', 'CONTACTED', 'IN_FACILITY', 'COMPLETED', 'REFUNDED', 'USED', 'OPEN'].includes(status)) {
    palette = 'bg-[#EDF2F8] text-[#3B5984] border-[#526F9B]/20';
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-[6px] border whitespace-nowrap shrink-0 ${palette} ${className}`}
    >
      {label}
    </span>
  );
};

// =========================================================================
// TABS
// =========================================================================
export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export const Tabs: React.FC<{
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ items, activeId, onChange, className = '' }) => (
  <div
    className={`inline-flex items-center gap-1 p-1 bg-[#F0F1F3] rounded-[10px] overflow-x-auto max-w-full ${className}`}
    role="tablist"
  >
    {items.map((item, idx) => {
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={active}
          tabIndex={active ? 0 : -1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              const next = items[(idx + 1) % items.length];
              soundEngine.play('ui.toggle');
              onChange(next.id);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              const prev = items[(idx - 1 + items.length) % items.length];
              soundEngine.play('ui.toggle');
              onChange(prev.id);
            }
          }}
          onClick={() => {
            soundEngine.play('ui.toggle');
            onChange(item.id);
          }}
          className={`h-8 px-3 rounded-[7px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            active
              ? 'bg-white text-[#17181C] shadow-xs border border-[#E2E4E8]'
              : 'text-[#565B64] hover:text-[#17181C]'
          }`}
        >
          {item.label}
          {item.count !== undefined && (
            <span className="ml-1.5 font-mono-tabular text-[11px] text-[#565B64]">
              ({item.count})
            </span>
          )}
        </button>
      );
    })}
  </div>
);

// =========================================================================
// DIALOG & DRAWER
// =========================================================================
export const Dialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidthClass = 'max-w-2xl' }) => {
  const prevOpenRef = React.useRef(false);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  // AUD-30 & Phase 9 A11y: Play open sound + move initial focus into dialog + restore focus on close
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      soundEngine.play('ui.open');
      requestAnimationFrame(() => {
        const panel = panelRef.current;
        if (!panel) return;
        const first = panel.querySelector<HTMLElement>(
          'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        );
        (first ?? panel).focus();
      });
    } else if (!open && prevOpenRef.current) {
      previousFocusRef.current?.focus?.();
    }
    prevOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        soundEngine.play('ui.close');
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const reduced = prefersReducedMotion();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : MOTION_TIMING.pressSec }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#17181C]/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
            transition={{ duration: reduced ? 0 : MOTION_TIMING.dialogSec, ease: MOTION_TIMING.easeSolar }}
            className={`w-full ${maxWidthClass} bg-white border border-[#E2E4E8] rounded-[18px] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col`}
          >
            <div className="px-6 py-4 border-b border-[#E9EAEE] flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-[#17181C]">{title}</h3>
                {subtitle && <p className="text-xs sm:text-sm text-[#686D76] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('ui.close');
                  onClose();
                }}
                aria-label="Close dialog"
                className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#686D76] hover:bg-[#F0F1F3] hover:text-[#17181C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, widthClass = 'max-w-lg', children }) => {
  const prevOpenRef = React.useRef(false);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const drawerPanelRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      soundEngine.play('ui.open');
      requestAnimationFrame(() => {
        const panel = drawerPanelRef.current;
        if (!panel) return;
        const first = panel.querySelector<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        (first ?? panel).focus();
      });
    } else if (!open && prevOpenRef.current) {
      previousFocusRef.current?.focus?.();
    }
    prevOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        soundEngine.play('ui.close');
        onClose();
        return;
      }
      if (e.key === 'Tab' && drawerPanelRef.current) {
        const focusables = drawerPanelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const reduced = prefersReducedMotion();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : MOTION_TIMING.pressSec }}
          className="fixed inset-0 z-50 flex justify-end bg-[#17181C]/40 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            ref={drawerPanelRef}
            tabIndex={-1}
            initial={reduced ? { opacity: 1 } : { x: 40, opacity: 0.85 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }}
            transition={{ duration: reduced ? 0 : MOTION_TIMING.drawerSec, ease: MOTION_TIMING.easeSolar }}
            className={`w-full ${widthClass} bg-white h-full border-l border-[#E2E4E8] shadow-2xl flex flex-col`}
          >
            <div className="px-6 py-4 border-b border-[#E9EAEE] flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-[#17181C]">{title}</h3>
                {subtitle && <p className="text-xs sm:text-sm text-[#686D76] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('ui.close');
                  onClose();
                }}
                aria-label="Close drawer"
                className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#686D76] hover:bg-[#F0F1F3] hover:text-[#17181C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// =========================================================================
// EMPTY & ERROR STATES + PAGINATION
// =========================================================================
export const EmptyState: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="py-12 px-6 text-center bg-white border border-dashed border-[#E2E4E8] rounded-[14px]">
    <p className="text-sm font-semibold text-[#17181C]">{title}</p>
    {description && <p className="text-xs text-[#686D76] mt-1 max-w-md mx-auto">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}> = ({ message, onRetry, retryLabel = 'Thử lại' }) => (
  <div className="p-4 rounded-[12px] bg-[#FDECE9] border border-[#B42318]/25 flex items-start justify-between gap-4">
    <div className="flex items-start gap-2.5 text-sm text-[#B42318]">
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <Button size="sm" variant="outline" onClick={onRetry}>
        {retryLabel}
      </Button>
    )}
  </div>
);

export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
  totalItems?: number;
  pageSize?: number;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
}> = ({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  onPageSizeChange,
  pageSizeOptions = [10, 15, 25, 50],
}) => {
  if (totalPages <= 1 && !onPageSizeChange) return null;

  const safePage = Math.max(1, Math.min(totalPages, page));
  const startItem =
    totalItems !== undefined && pageSize !== undefined && totalItems > 0
      ? (safePage - 1) * pageSize + 1
      : undefined;
  const endItem =
    totalItems !== undefined && pageSize !== undefined && startItem !== undefined
      ? Math.min(totalItems, safePage * pageSize)
      : undefined;

  // Build compact sliding window of page numbers
  const pages: Array<number | 'ellipsis'> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (safePage > 3) pages.push('ellipsis');
    const winStart = Math.max(2, safePage - 1);
    const winEnd = Math.min(totalPages - 1, safePage + 1);
    for (let i = winStart; i <= winEnd; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E9EAEE] text-xs text-[#686D76]">
      <div className="flex items-center gap-3">
        <span className="font-mono-tabular">
          {startItem !== undefined && endItem !== undefined && totalItems !== undefined
            ? `${startItem}–${endItem} / ${totalItems}`
            : `${safePage} / ${totalPages}${totalItems !== undefined ? ` · ${totalItems}` : ''}`}
        </span>
        {onPageSizeChange && pageSize !== undefined && (
          <div className="inline-flex items-center gap-1 rounded-[8px] border border-[#E2E4E8] bg-[#F7F8FA] p-0.5" role="group" aria-label="Rows per page">
            {pageSizeOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  soundEngine.play('ui.toggle');
                  onPageSizeChange(opt);
                }}
                className={`h-7 px-2 rounded-[6px] font-mono-tabular text-[11px] font-semibold transition-colors cursor-pointer ${
                  opt === pageSize
                    ? 'bg-[#17181C] text-white'
                    : 'text-[#686D76] hover:text-[#17181C]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>
          {pages.map((p, idx) =>
            p === 'ellipsis' ? (
              <span key={`el_${idx}`} className="px-1.5 text-[#858A93]">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => {
                  soundEngine.play('ui.tap');
                  onPageChange(p);
                }}
                className={`h-9 min-w-[34px] px-2 rounded-[10px] text-xs font-mono-tabular font-medium border transition-colors cursor-pointer ${
                  p === safePage
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#17181C] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                }`}
              >
                {p}
              </button>
            ),
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// TOAST STORE & HOST
// =========================================================================
interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'warning' | 'info';
  title: string;
  detail?: string;
  silent?: boolean;
}

interface ToastStore {
  items: ToastItem[];
  push: (item: Omit<ToastItem, 'id'>) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  items: [],
  push: (item) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (!item.silent) {
      if (item.kind === 'success') soundEngine.play('action.success');
      else if (item.kind === 'error') soundEngine.play('action.error');
      else if (item.kind === 'warning') soundEngine.play('action.warning');
    }

    set((s) => ({ items: [...s.items.slice(-3), { ...item, id }] }));
    setTimeout(() => {
      set((s) => ({ items: s.items.filter((t) => t.id !== id) }));
    }, 4500);
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export const ToastHost: React.FC = () => {
  const { items, dismiss } = useToastStore();
  const reduced = prefersReducedMotion();

  return (
    <div
      className="fixed bottom-20 lg:bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      <AnimatePresence>
        {items.map((t) => {
          const icon =
            t.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
            ) : t.kind === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#B42318] shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[#A16207] shrink-0 mt-0.5" />
            );

          return (
            <motion.div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: reduced ? 0 : MOTION_TIMING.pressSec }}
              className="pointer-events-auto bg-white border border-[#E2E4E8] rounded-[12px] p-3.5 shadow-lg flex items-start gap-3"
            >
              {icon}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[#17181C]">{t.title}</p>
                {t.detail && <p className="text-xs text-[#686D76] mt-0.5">{t.detail}</p>}
              </div>
              <button
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="text-[#858A93] hover:text-[#17181C] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
