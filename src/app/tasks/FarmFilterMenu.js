'use client';

import { useState, useRef, useEffect } from 'react';
import styles from './farm.module.css';

export default function FarmFilterMenu({
  options = [],
  value,
  onChange,
  defaultValue = 'ALL',
  label = 'Filter',
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  const isFiltered = value !== defaultValue;
  const activeOption = options.find((opt) => opt.value === value);

  return (
    <div className={styles.filterMenuWrap} ref={wrapRef}>
      <button
        type="button"
        className={`${styles.filterIconBtn} ${isFiltered ? styles.filterIconBtnActive : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={activeOption ? `${label}: ${activeOption.label}` : label}
        aria-expanded={open}
        title={activeOption ? `Filter aktif: ${activeOption.label}` : label}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
        {isFiltered && <span className={styles.filterActiveDot} aria-hidden="true" />}
      </button>

      {open && (
        <div className={styles.filterPopover} role="menu">
          <div className={styles.filterPopoverHeader}>{label}</div>
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={`${styles.filterPopoverItem} ${
                  active ? styles.filterPopoverItemActive : ''
                }`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {opt.count !== undefined && (
                  <span className={styles.filterPopoverCount}>{opt.count}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
