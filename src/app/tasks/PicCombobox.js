'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import UserAvatar from '@/components/UserAvatar';
import styles from './tasks.module.css';

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function isSubsequence(needle, haystack) {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j += 1) {
    if (needle[i] === haystack[j]) i += 1;
  }
  return i === needle.length;
}

function scoreAssigneeMatch(assignee, rawQuery) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { matched: true, isAutoCorrect: false, score: 0 };

  const name = (assignee.name || '').toLowerCase();
  const roleLabel = (assignee.roleLabel || assignee.role || '').toLowerCase();

  if (name === q) return { matched: true, isAutoCorrect: false, score: 100 };
  if (name.startsWith(q)) return { matched: true, isAutoCorrect: false, score: 90 };
  if (name.includes(q)) return { matched: true, isAutoCorrect: false, score: 80 };
  if (roleLabel.includes(q)) return { matched: true, isAutoCorrect: false, score: 70 };

  const tokens = [...name.split(/\s+/), ...roleLabel.split(/\s+/)].filter(Boolean);
  let bestDist = Infinity;
  let bestTokenLen = 1;

  for (const tok of tokens) {
    const dist = levenshtein(q, tok);
    if (dist < bestDist) {
      bestDist = dist;
      bestTokenLen = tok.length;
    }
    if (tok.length > q.length && q.length >= 3) {
      const prefixDist = levenshtein(q, tok.slice(0, q.length));
      if (prefixDist < bestDist) {
        bestDist = prefixDist;
        bestTokenLen = q.length;
      }
    }
  }

  const fullDist = levenshtein(q, name);
  if (fullDist < bestDist) {
    bestDist = fullDist;
    bestTokenLen = name.length;
  }

  const maxAllowedDist = Math.max(2, Math.floor(Math.max(q.length, bestTokenLen) * 0.45));
  const subseq = q.length >= 2 && isSubsequence(q, name.replace(/\s+/g, ''));

  if (bestDist <= maxAllowedDist || subseq) {
    const fuzzyScore = 60 - bestDist * 8 + (subseq ? 5 : 0);
    return { matched: true, isAutoCorrect: true, score: fuzzyScore };
  }

  return { matched: false, isAutoCorrect: false, score: -1 };
}

export default function PicCombobox({
  assignees = [],
  multiple = false,
  selectedId = '',
  selectedIds = [],
  minSelected = 1,
  fallbackAssignee = null,
  preferredDivision = '',
  onSelect,
  onSelectIds,
  placeholder = 'Pilih PIC Staf...',
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [showAllDivisions, setShowAllDivisions] = useState(false);
  const [prevDivision, setPrevDivision] = useState(preferredDivision);
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  if (preferredDivision !== prevDivision) {
    setPrevDivision(preferredDivision);
    setShowAllDivisions(false);
  }

  const divisionMatches = useMemo(() => {
    if (!preferredDivision) return [];
    return assignees.filter((a) => a.role === preferredDivision);
  }, [assignees, preferredDivision]);

  const hasDivisionFilter = divisionMatches.length > 0;
  const activePool = useMemo(() => {
    if (hasDivisionFilter && !showAllDivisions) {
      return divisionMatches;
    }
    return assignees;
  }, [hasDivisionFilter, showAllDivisions, divisionMatches, assignees]);

  const selectedList = useMemo(() => {
    if (multiple) {
      const idSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
      const matched = [];
      for (const id of idSet) {
        const found = assignees.find((a) => a.id === id);
        if (found) matched.push(found);
      }
      return matched;
    }
    const found = assignees.find((a) => a.id === selectedId || a.name === selectedId);
    if (found) return [found];
    if (fallbackAssignee?.name) return [fallbackAssignee];
    const first = activePool[0] || assignees[0] || null;
    return first ? [first] : [];
  }, [multiple, selectedIds, assignees, activePool, selectedId, fallbackAssignee]);

  const selectedAssignee = selectedList[0] || null;
  const selectedIdSet = useMemo(
    () => new Set(selectedList.map((u) => u.id).filter(Boolean)),
    [selectedList]
  );

  useEffect(() => {
    if (!isOpen) return undefined;

    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);

    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const { items, hasAutoCorrect } = useMemo(() => {
    const scored = activePool
      .map((a) => {
        const res = scoreAssigneeMatch(a, query);
        const matchesDiv = preferredDivision && a.role === preferredDivision ? 1 : 0;
        return {
          assignee: a,
          ...res,
          matchesDiv,
        };
      })
      .filter((entry) => entry.matched);

    scored.sort((a, b) => {
      if (query.trim()) {
        if (b.score !== a.score) return b.score - a.score;
      }
      if (b.matchesDiv !== a.matchesDiv) return b.matchesDiv - a.matchesDiv;
      return (a.assignee.name || '').localeCompare(b.assignee.name || '');
    });

    const usedAutoCorrect =
      query.trim().length > 0 &&
      scored.length > 0 &&
      scored.every((item) => item.isAutoCorrect);

    return {
      items: scored,
      hasAutoCorrect: usedAutoCorrect,
    };
  }, [activePool, query, preferredDivision]);

  const safeActiveIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

  const commitMultiIds = (nextIds) => {
    const nextUsers = nextIds
      .map((id) => assignees.find((a) => a.id === id))
      .filter(Boolean);
    onSelectIds?.(nextIds, nextUsers);
  };

  const handleChoose = (assignee) => {
    if (multiple) {
      const currentIds = Array.isArray(selectedIds) ? [...selectedIds] : [];
      if (currentIds.includes(assignee.id)) {
        if (currentIds.length <= minSelected) {
          return;
        }
        commitMultiIds(currentIds.filter((id) => id !== assignee.id));
      } else {
        commitMultiIds([...currentIds, assignee.id]);
      }
      setQuery('');
      searchInputRef.current?.focus();
      return;
    }

    onSelect?.(assignee);
    setIsOpen(false);
    setQuery('');
    setActiveIndex(0);
  };

  const handleRemoveChip = (idToRemove) => {
    if (!multiple || disabled) return;
    const currentIds = Array.isArray(selectedIds) ? selectedIds : [];
    if (currentIds.length <= minSelected) return;
    commitMultiIds(currentIds.filter((id) => id !== idToRemove));
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === 'Enter') {
      if (items.length > 0) {
        e.preventDefault();
        handleChoose(items[safeActiveIndex].assignee);
      }
    }
  };

  return (
    <div className={styles.picComboWrapper} ref={containerRef}>
      {multiple && selectedList.length > 0 && (
        <div className={styles.picSelectedChipsRow}>
          {selectedList.map((user) => (
            <span key={user.id} className={styles.picSelectedChip}>
              <UserAvatar user={user} size="xs" />
              <span className={styles.picSelectedChipName}>{user.name}</span>
              {!disabled && selectedList.length > minSelected && (
                <button
                  type="button"
                  className={styles.picSelectedChipRemove}
                  onClick={() => handleRemoveChip(user.id)}
                  aria-label={`Hapus ${user.name}`}
                  title={`Hapus ${user.name}`}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <button
        type="button"
        className={`${styles.picComboTrigger} ${isOpen ? styles.picComboTriggerOpen : ''}`}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => !prev);
          setActiveIndex(0);
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className={styles.picComboSelected}>
          {multiple ? (
            <span className={selectedList.length > 0 ? styles.picComboName : styles.picComboPlaceholder}>
              {selectedList.length > 0
                ? `+ Tambah / Ubah PIC (${selectedList.length} terpilih)`
                : placeholder}
            </span>
          ) : selectedAssignee ? (
            <>
              <UserAvatar user={selectedAssignee} size="xs" />
              <div className={styles.picComboSelectedText}>
                <span className={styles.picComboName}>{selectedAssignee.name}</span>
                <span className={styles.picComboRole}>
                  {selectedAssignee.roleLabel || selectedAssignee.role}
                </span>
              </div>
            </>
          ) : (
            <span className={styles.picComboPlaceholder}>{placeholder}</span>
          )}
        </div>

        <svg
          className={`${styles.picComboChevron} ${isOpen ? styles.picComboChevronOpen : ''}`}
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
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {isOpen && !disabled && (
        <div className={styles.picComboPopover} role="listbox" aria-multiselectable={multiple || undefined} aria-label="Pilih PIC Staf">
          <div className={styles.picComboSearchWrap}>
            <svg
              className={styles.picComboSearchIcon}
              width="13"
              height="13"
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
              className={styles.picComboSearchInput}
              placeholder="Ketik nama / role (auto-koreksi aktif)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className={styles.picComboClearBtn}
                onClick={() => {
                  setQuery('');
                  setActiveIndex(0);
                  searchInputRef.current?.focus();
                }}
                aria-label="Hapus pencarian"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            )}
          </div>

          {preferredDivision && (
            <div className={styles.picDivisionFilterBar}>
              {hasDivisionFilter ? (
                <>
                  <span>
                    {showAllDivisions
                      ? `Menampilkan semua staf (${assignees.length})`
                      : `Terfilter divisi terpilih (${divisionMatches.length})`}
                  </span>
                  {assignees.length > divisionMatches.length && (
                    <button
                      type="button"
                      className={styles.picShowAllToggle}
                      onClick={() => {
                        setShowAllDivisions((prev) => !prev);
                        setActiveIndex(0);
                      }}
                    >
                      {showAllDivisions ? 'Filter divisi ini' : `Lihat semua (${assignees.length})`}
                    </button>
                  )}
                </>
              ) : (
                <span>Belum ada staf di divisi ini — tampilkan semua staf</span>
              )}
            </div>
          )}

          {hasAutoCorrect && items[0] && (
            <div className={styles.picAutoCorrectBar}>
              <span>
                Koreksi terdekat: <strong>{items[0].assignee.name}</strong>
              </span>
              <button
                type="button"
                className={styles.picAutoCorrectApplyBtn}
                onClick={() => handleChoose(items[0].assignee)}
              >
                Pakai
              </button>
            </div>
          )}

          <div className={styles.picComboList}>
            {items.length === 0 ? (
              <div className={styles.picComboEmpty}>
                Tidak ada staf internal yang cocok dengan &quot;{query}&quot;.
              </div>
            ) : (
              items.map(({ assignee, matchesDiv }, idx) => {
                const isSelected = selectedIdSet.has(assignee.id);
                const isHighlighted = idx === safeActiveIndex;
                return (
                  <button
                    key={assignee.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`${styles.picComboOption} ${
                      isSelected ? styles.picComboOptionSelected : ''
                    } ${isHighlighted ? styles.picComboOptionActive : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleChoose(assignee)}
                  >
                    <UserAvatar user={assignee} size="sm" />
                    <div className={styles.picComboOptionText}>
                      <div className={styles.picComboOptionNameRow}>
                        <span className={styles.picComboOptionName}>{assignee.name}</span>
                        {matchesDiv === 1 && (
                          <span className={styles.picDivisionMatchPill}>Sesuai Divisi</span>
                        )}
                      </div>
                      <span className={styles.picComboOptionRole}>
                        {assignee.roleLabel || assignee.role}
                      </span>
                    </div>
                    {isSelected && (
                      <svg
                        className={styles.picComboCheckIcon}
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
        </div>
      )}
    </div>
  );
}
