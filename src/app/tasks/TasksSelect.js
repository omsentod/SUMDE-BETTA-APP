'use client';

import { useState, useRef, useEffect, useLayoutEffect, useMemo, useId } from 'react';
import { createPortal } from 'react-dom';
import styles from './tasksSelect.module.css';

const VIEWPORT_PAD = 12;
const MENU_GAP = 6;
const ESTIMATED_OPTION_HEIGHT = 38;

function getStatusToneClass(tone) {
  if (tone === 'done') return styles.statusDone;
  if (tone === 'progress') return styles.statusProgress;
  return styles.statusTodo;
}

export default function TasksSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Pilih opsi...',
  prefixLabel = '',
  ariaLabel,
  id,
  disabled = false,
  variant = 'field', // 'field' | 'filter' | 'compact' | 'status'
  statusTone = 'todo',
  highlightActive = false,
  searchable = 'auto',
  searchPlaceholder = 'Cari opsi...',
  align = 'left',
  fullWidth = false,
  className = '',
}) {
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isMobile, setIsMobile] = useState(false);

  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);

  const normalizedOptions = useMemo(
    () =>
      (options || []).map((opt) =>
        typeof opt === 'string'
          ? { value: opt, label: opt }
          : {
              value: opt.value ?? '',
              label: opt.label ?? String(opt.value ?? ''),
              sublabel: opt.sublabel || '',
              disabled: Boolean(opt.disabled),
            }
      ),
    [options]
  );

  const selectedOption = useMemo(
    () => normalizedOptions.find((o) => String(o.value) === String(value ?? '')) || null,
    [normalizedOptions, value]
  );

  const showSearch = useMemo(() => {
    if (searchable === true) return true;
    if (searchable === false) return false;
    return normalizedOptions.length >= 7;
  }, [searchable, normalizedOptions.length]);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (o) =>
        String(o.label).toLowerCase().includes(q) ||
        String(o.sublabel || '').toLowerCase().includes(q)
    );
  }, [normalizedOptions, search]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Desktop Floating Menu Coordinates via DOM ref CSS vars (no inline JSX style prop)
  useLayoutEffect(() => {
    if (!open || isMobile || !triggerRef.current || !menuRef.current) return undefined;

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      const menuEl = menuRef.current;
      if (!triggerEl || !menuEl) return;

      const rect = triggerEl.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const viewportW = window.innerWidth;

      const minWidth = Math.max(rect.width, variant === 'filter' || variant === 'compact' ? 196 : 210);
      const maxWidth = Math.min(340, viewportW - VIEWPORT_PAD * 2);

      const spaceBelow = viewportH - rect.bottom - MENU_GAP - VIEWPORT_PAD;
      const spaceAbove = rect.top - MENU_GAP - VIEWPORT_PAD;
      const estimatedH = Math.min(280, normalizedOptions.length * ESTIMATED_OPTION_HEIGHT + (showSearch ? 56 : 16));

      const openUpward = spaceBelow < Math.min(180, estimatedH) && spaceAbove > spaceBelow;
      const maxListH = Math.max(130, Math.min(280, (openUpward ? spaceAbove : spaceBelow) - (showSearch ? 52 : 10)));

      menuEl.style.setProperty('--ts-min-w', `${Math.round(minWidth)}px`);
      menuEl.style.setProperty('--ts-max-w', `${Math.round(maxWidth)}px`);
      menuEl.style.setProperty('--ts-max-h', `${Math.round(maxListH)}px`);

      const measuredRect = menuEl.getBoundingClientRect();
      const actualWidth = measuredRect.width || minWidth;
      const actualHeight = measuredRect.height || estimatedH;

      let left = align === 'right' ? rect.right - actualWidth : rect.left;
      if (left + actualWidth > viewportW - VIEWPORT_PAD) {
        left = viewportW - VIEWPORT_PAD - actualWidth;
      }
      if (left < VIEWPORT_PAD) {
        left = VIEWPORT_PAD;
      }

      let top = openUpward
        ? Math.max(VIEWPORT_PAD, rect.top - MENU_GAP - actualHeight)
        : rect.bottom + MENU_GAP;
      if (!openUpward && top + actualHeight > viewportH - VIEWPORT_PAD) {
        top = Math.max(VIEWPORT_PAD, viewportH - VIEWPORT_PAD - actualHeight);
      }

      menuEl.style.setProperty('--ts-top', `${Math.round(top)}px`);
      menuEl.style.setProperty('--ts-left', `${Math.round(left)}px`);
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, isMobile, align, variant, normalizedOptions.length, showSearch, filteredOptions.length]);

  // Body scroll lock when mobile bottom sheet is open
  useEffect(() => {
    if (!open || !isMobile) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isMobile]);

  // Focus search input when menu opens
  useEffect(() => {
    if (!open || !showSearch) return undefined;
    const idTimer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(idTimer);
  }, [open, showSearch]);

  // Outside pointer & Escape handling
  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (e) => {
      if (
        rootRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const closeMenu = () => {
    setOpen(false);
  };

  const openMenu = () => {
    if (disabled) return;
    setSearch('');
    const currentIdx = normalizedOptions.findIndex((o) => String(o.value) === String(value ?? ''));
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
    setOpen(true);
  };

  const toggleMenu = () => {
    if (open) closeMenu();
    else openMenu();
  };

  const handleSelectOption = (opt) => {
    if (!opt || opt.disabled) return;
    onChange?.(opt.value);
    closeMenu();
    if (!isMobile) {
      triggerRef.current?.focus();
    }
  };

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'Tab') {
      closeMenu();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => {
        let next = prev + 1;
        while (next < filteredOptions.length && filteredOptions[next].disabled) next += 1;
        return next < filteredOptions.length ? next : 0;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => {
        let next = prev - 1;
        while (next >= 0 && filteredOptions[next].disabled) next -= 1;
        return next >= 0 ? next : filteredOptions.length - 1;
      });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(Math.max(0, filteredOptions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        handleSelectOption(target);
      }
    }
  };

  const triggerVariantClass =
    variant === 'filter'
      ? styles.triggerFilter
      : variant === 'compact'
      ? styles.triggerCompact
      : variant === 'status'
      ? `${styles.triggerStatus} ${getStatusToneClass(statusTone)}`
      : styles.triggerField;

  const isFieldFull = variant === 'field' || fullWidth;

  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${isFieldFull ? styles.rootFull : ''} ${className}`.trim()}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        className={`${styles.trigger} ${triggerVariantClass} ${
          open ? styles.triggerOpen : ''
        } ${highlightActive ? styles.triggerActiveFilter : ''}`.trim()}
        onClick={toggleMenu}
        onKeyDown={handleKeyDown}
      >
        <span className={styles.triggerContent}>
          {prefixLabel && <span className={styles.prefixLabel}>{prefixLabel}</span>}
          <span
            className={`${styles.valueText} ${
              !selectedOption ? styles.valuePlaceholder : ''
            }`.trim()}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <svg
          className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`.trim()}
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        !isMobile &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || 'Pilihan opsi'}
            className={styles.portalPopover}
            onKeyDown={handleKeyDown}
          >
            {showSearch && (
              <div className={styles.searchWrap}>
                <svg
                  className={styles.searchIcon}
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  ref={searchRef}
                  type="text"
                  className={styles.searchInput}
                  placeholder={searchPlaceholder}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setHighlightedIndex(0);
                  }}
                />
              </div>
            )}

            <div className={styles.optionsList}>
              {filteredOptions.length === 0 ? (
                <div className={styles.emptyOptions}>Opsi tidak ditemukan</div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = String(opt.value) === String(value ?? '');
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      className={`${styles.optionItem} ${
                        isSelected ? styles.optionItemSelected : ''
                      } ${isHighlighted ? styles.optionItemHighlighted : ''}`.trim()}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelectOption(opt)}
                    >
                      <span className={styles.optionTextGroup}>
                        <span className={styles.optionLabel}>{opt.label}</span>
                        {opt.sublabel && (
                          <span className={styles.optionSub}>{opt.sublabel}</span>
                        )}
                      </span>
                      {isSelected && (
                        <svg
                          className={styles.optionCheck}
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}

      {open &&
        typeof document !== 'undefined' &&
        isMobile &&
        createPortal(
          <div className={styles.sheetBackdrop} onClick={closeMenu}>
            <div
              ref={menuRef}
              id={listboxId}
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel || 'Pilih opsi'}
              className={styles.sheetCard}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.sheetHandleWrap} aria-hidden="true">
                <span className={styles.sheetHandle} />
              </div>

              <div className={styles.sheetHeader}>
                <h3 className={styles.sheetTitle}>{ariaLabel || placeholder}</h3>
                <button
                  type="button"
                  className={styles.sheetCloseBtn}
                  onClick={closeMenu}
                  aria-label="Tutup pilihan"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {showSearch && (
                <div className={styles.searchWrap}>
                  <svg
                    className={styles.searchIcon}
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    ref={searchRef}
                    type="text"
                    className={styles.searchInput}
                    placeholder={searchPlaceholder}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              )}

              <div className={styles.sheetBodyList} role="listbox" aria-label={ariaLabel || 'Pilihan opsi'}>
                {filteredOptions.length === 0 ? (
                  <div className={styles.emptyOptions}>Opsi tidak ditemukan</div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const isSelected = String(opt.value) === String(value ?? '');
                    return (
                      <button
                        key={`${opt.value}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        className={`${styles.sheetOptionItem} ${
                          isSelected ? styles.sheetOptionItemSelected : ''
                        }`.trim()}
                        onClick={() => handleSelectOption(opt)}
                      >
                        <span className={styles.optionTextGroup}>
                          <span className={styles.optionLabel}>{opt.label}</span>
                          {opt.sublabel && (
                            <span className={styles.optionSub}>{opt.sublabel}</span>
                          )}
                        </span>
                        {isSelected && (
                          <svg
                            className={styles.optionCheck}
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
