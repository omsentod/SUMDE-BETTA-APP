'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './finance.module.css';

const emptySubscribe = () => () => {};

function useIsMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function useIsMobile(breakpoint = 767) {
  return useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener('resize', onStoreChange);
      return () => window.removeEventListener('resize', onStoreChange);
    },
    () => window.innerWidth <= breakpoint,
    () => false
  );
}

const DOT_CLASS_MAP = {
  success: styles.selectDotSuccess,
  warning: styles.selectDotWarning,
  danger: styles.selectDotDanger,
  info: styles.selectDotInfo,
  neutral: styles.selectDotNeutral,
};

export default function FinanceSelect({
  id,
  value,
  onChange,
  options = [],
  placeholder = 'Pilih opsi...',
  ariaLabel,
  disabled = false,
  searchable,
  searchPlaceholder = 'Cari pilihan...',
  fullWidth = true,
  isActive = false,
  leadingIcon = null,
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const isMobile = useIsMobile(767);
  const mounted = useIsMounted();

  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);
  const optionRefs = useRef([]);

  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;

  const shouldSearch = searchable ?? options.length >= 7;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const labelMatch = String(opt.label || '').toLowerCase().includes(q);
      const subMatch = String(opt.sublabel || '').toLowerCase().includes(q);
      return labelMatch || subMatch;
    });
  }, [options, search]);

  const positionDesktopMenu = useCallback(() => {
    if (isMobile || !triggerRef.current || !menuRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 6;

    const menuEl = menuRef.current;
    const estimatedMenuHeight = Math.min(menuEl.offsetHeight || 280, 340);
    const spaceBelow = viewportH - triggerRect.bottom - margin;
    const spaceAbove = triggerRect.top - margin;

    const openUpward = spaceBelow < Math.min(estimatedMenuHeight, 220) && spaceAbove > spaceBelow;
    menuEl.dataset.placement = openUpward ? 'top' : 'bottom';

    const minW = Math.max(triggerRect.width, 190);
    const maxW = Math.min(360, viewportW - margin * 2);
    const actualW = Math.min(Math.max(menuEl.offsetWidth || minW, minW), maxW);

    let left = triggerRect.left;
    if (left + actualW > viewportW - margin) {
      left = Math.max(margin, triggerRect.right - actualW);
    }
    left = Math.max(margin, Math.min(left, viewportW - actualW - margin));

    const top = openUpward
      ? Math.max(margin, triggerRect.top - gap - (menuEl.offsetHeight || estimatedMenuHeight))
      : Math.min(viewportH - margin - 120, triggerRect.bottom + gap);

    menuEl.style.setProperty('--fs-top', `${Math.round(top)}px`);
    menuEl.style.setProperty('--fs-left', `${Math.round(left)}px`);
    menuEl.style.setProperty('--fs-min-w', `${Math.round(triggerRect.width)}px`);
    menuEl.style.setProperty('--fs-max-w', `${Math.round(maxW)}px`);
  }, [isMobile]);

  useLayoutEffect(() => {
    if (!isOpen || isMobile) return undefined;
    positionDesktopMenu();
    const rafId = window.requestAnimationFrame(positionDesktopMenu);

    const handleReposition = () => positionDesktopMenu();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, isMobile, filteredOptions.length, positionDesktopMenu]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutside = (event) => {
      const target = event.target;
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
      setSearch('');
    };

    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
        setSearch('');
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isMobile) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, isMobile]);

  useEffect(() => {
    if (!isOpen || !shouldSearch) return undefined;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen, shouldSearch]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  const openMenu = () => {
    const selectedIdx = options.findIndex((opt) => opt.value === value);
    setSearch('');
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setIsOpen(true);
  };

  const closeMenu = () => {
    setIsOpen(false);
    setSearch('');
  };

  const handleToggle = () => {
    if (disabled) return;
    if (isOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  };

  const handlePick = (optValue) => {
    onChange?.(optValue);
    closeMenu();
    triggerRef.current?.focus();
  };

  const handleKeyboardNav = (event) => {
    if (disabled) return;
    const count = filteredOptions.length;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        openMenu();
        return;
      }
      if (count === 0) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setHighlightedIndex((prev) => {
        const start = prev >= 0 && prev < count ? prev : 0;
        return (start + delta + count) % count;
      });
    } else if (event.key === 'Home' && isOpen && count > 0) {
      event.preventDefault();
      setHighlightedIndex(0);
    } else if (event.key === 'End' && isOpen && count > 0) {
      event.preventDefault();
      setHighlightedIndex(count - 1);
    } else if (event.key === 'Enter' || (event.key === ' ' && document.activeElement !== searchInputRef.current)) {
      if (!isOpen) {
        event.preventDefault();
        openMenu();
      } else if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        event.preventDefault();
        handlePick(filteredOptions[highlightedIndex].value);
      }
    } else if (event.key === 'Tab' && isOpen) {
      closeMenu();
    }
  };

  const menuMarkup =
    isOpen && mounted && typeof document !== 'undefined'
      ? createPortal(
          <>
            {isMobile && (
              <div
                className={styles.selectSheetBackdrop}
                onClick={closeMenu}
                aria-hidden="true"
              />
            )}
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              onKeyDown={handleKeyboardNav}
              className={isMobile ? styles.selectSheetMenu : styles.selectFloatingMenu}
            >
              {isMobile && (
                <>
                  <div className={styles.selectSheetHandle} aria-hidden="true" />
                  <div className={styles.selectSheetHead}>
                    <span className={styles.selectSheetTitle}>
                      {ariaLabel || placeholder}
                    </span>
                    <button
                      type="button"
                      className={styles.selectSheetClose}
                      onClick={closeMenu}
                      aria-label="Tutup pilihan"
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                </>
              )}

              {shouldSearch && (
                <div className={styles.selectSearchWrap}>
                  <svg
                    className={styles.selectSearchIcon}
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    ref={searchInputRef}
                    type="text"
                    className={styles.selectSearchInput}
                    placeholder={searchPlaceholder}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setHighlightedIndex(0);
                    }}
                  />
                  {search && (
                    <button
                      type="button"
                      className={styles.selectSearchClear}
                      onClick={() => {
                        setSearch('');
                        setHighlightedIndex(0);
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Bersihkan pencarian"
                    >
                      <svg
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
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  )}
                </div>
              )}

              <div className={styles.selectOptionsList}>
                {filteredOptions.length === 0 ? (
                  <div className={styles.selectEmptyMsg}>Tidak ada pilihan cocok</div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const isSelected = opt.value === value;
                    const isHighlighted = idx === highlightedIndex;
                    return (
                      <button
                        key={String(opt.value)}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onClick={() => handlePick(opt.value)}
                        className={`${styles.selectOptionItem} ${
                          isSelected ? styles.selectOptionItemSelected : ''
                        } ${isHighlighted ? styles.selectOptionItemHighlighted : ''}`.trim()}
                      >
                        <span className={styles.selectOptionMain}>
                          <span className={styles.selectOptionTitleRow}>
                            {opt.dotTone && DOT_CLASS_MAP[opt.dotTone] && (
                              <span
                                className={`${styles.selectDot} ${DOT_CLASS_MAP[opt.dotTone]}`}
                                aria-hidden="true"
                              />
                            )}
                            <span className={styles.selectOptionLabel}>{opt.label}</span>
                          </span>
                          {opt.sublabel && (
                            <span className={styles.selectOptionSublabel}>{opt.sublabel}</span>
                          )}
                        </span>

                        <span className={styles.selectOptionRight}>
                          {opt.badge && (
                            <span className={styles.selectOptionBadge}>{opt.badge}</span>
                          )}
                          {isSelected && (
                            <svg
                              className={styles.selectCheckIcon}
                              width="15"
                              height="15"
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
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <div
      ref={rootRef}
      className={`${styles.selectRoot} ${fullWidth ? styles.selectRootFull : ''} ${className}`.trim()}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={handleToggle}
        onKeyDown={handleKeyboardNav}
        className={`${styles.selectTrigger} ${isOpen ? styles.selectTriggerOpen : ''} ${
          isActive && !isOpen ? styles.selectTriggerActive : ''
        } ${!selectedOption ? styles.selectTriggerPlaceholder : ''}`.trim()}
      >
        <span className={styles.selectTriggerContent}>
          {leadingIcon && (
            <span className={styles.selectLeadingIcon} aria-hidden="true">
              {leadingIcon}
            </span>
          )}
          {selectedOption?.dotTone && DOT_CLASS_MAP[selectedOption.dotTone] && (
            <span
              className={`${styles.selectDot} ${DOT_CLASS_MAP[selectedOption.dotTone]}`}
              aria-hidden="true"
            />
          )}
          <span className={styles.selectTriggerLabel}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <svg
          className={`${styles.selectChevron} ${isOpen ? styles.selectChevronOpen : ''}`}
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
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {menuMarkup}
    </div>
  );
}
