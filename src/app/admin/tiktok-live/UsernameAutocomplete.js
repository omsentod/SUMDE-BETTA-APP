'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './tiktokLive.module.css';

function formatDisplayPhone(raw) {
  if (!raw) return '';
  const clean = String(raw).replace(/\D/g, '');
  if (clean.startsWith('62')) {
    return '0' + clean.slice(2);
  }
  return clean;
}

export default function UsernameAutocomplete({
  value = '',
  onChange,
  onSelectBuyer,
  existingBaskets = [],
  placeholder = 'contoh: @budi_betta',
  id = 'deal-username',
  autoFocus = false,
  required = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [remoteBuyers, setRemoteBuyers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef(null);
  const debounceTimerRef = useRef(null);

  // 1. Ekstrak database pembeli lokal dari baskets yang sedang dimuat (0ms latency)
  const localBuyers = useMemo(() => {
    if (!Array.isArray(existingBaskets)) return [];
    const map = new Map();
    for (const b of existingBaskets) {
      if (!b?.tiktokUsername) continue;
      const u = b.tiktokUsername.toLowerCase();
      const phone = b.whatsappNumber || b.order?.phone || null;
      const name = b.order?.name || null;

      if (!map.has(u)) {
        map.set(u, { username: b.tiktokUsername, whatsappNumber: phone, name });
      } else {
        const cur = map.get(u);
        if (!cur.whatsappNumber && phone) cur.whatsappNumber = phone;
        if (!cur.name && name) cur.name = name;
      }
    }
    return Array.from(map.values());
  }, [existingBaskets]);

  const cleanQuery = value.trim().replace(/^@+/, '').toLowerCase();

  // 2. Filter data lokal langsung saat admin mengetik
  const localMatches = useMemo(() => {
    if (!cleanQuery) return localBuyers.slice(0, 5);
    return localBuyers.filter((b) => b.username.toLowerCase().includes(cleanQuery)).slice(0, 6);
  }, [cleanQuery, localBuyers]);

  // 3. Debounced fetch ke backend untuk mencari pembeli historis dari DB
  useEffect(() => {
    if (!cleanQuery) {
      return undefined;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/admin/tiktok-live/buyers?q=${encodeURIComponent(cleanQuery)}`);
        const data = await res.json();
        if (data && Array.isArray(data.buyers)) {
          setRemoteBuyers(data.buyers);
        }
      } catch {
        // Fallback gunakan lokal jika offline/network error
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [cleanQuery]);

  // 4. Gabungkan hasil lokal + remote tanpa duplikat
  const suggestions = useMemo(() => {
    const map = new Map();
    localMatches.forEach((b) => map.set(b.username.toLowerCase(), b));

    if (cleanQuery && Array.isArray(remoteBuyers)) {
      remoteBuyers.forEach((b) => {
        const k = b.username.toLowerCase();
        if (!map.has(k)) {
          map.set(k, b);
        } else {
          const cur = map.get(k);
          if (!cur.whatsappNumber && b.whatsappNumber) cur.whatsappNumber = b.whatsappNumber;
          if (!cur.name && b.name) cur.name = b.name;
        }
      });
    }

    // Urutkan yang exact match atau prefix match ke atas
    const arr = Array.from(map.values());
    if (cleanQuery) {
      arr.sort((a, b) => {
        const aStarts = a.username.toLowerCase().startsWith(cleanQuery);
        const bStarts = b.username.toLowerCase().startsWith(cleanQuery);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return a.username.localeCompare(b.username);
      });
    }
    return arr.slice(0, 8);
  }, [localMatches, remoteBuyers, cleanQuery]);

  // Klik di luar container untuk menutup dropdown
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSelect = (buyer) => {
    onChange(`@${buyer.username}`);
    setIsOpen(false);
    setHighlightedIndex(-1);
    if (onSelectBuyer) {
      onSelectBuyer(buyer);
    }
  };

  const handleKeyDown = (e) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === 'ArrowDown') {
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
        e.preventDefault();
        handleSelect(suggestions[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  };

  return (
    <div className={styles.autocompleteWrap} ref={containerRef}>
      <input
        id={id}
        type="text"
        className={styles.input}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
          setHighlightedIndex(-1);
        }}
        onFocus={() => {
          setIsOpen(true);
        }}
        onKeyDown={handleKeyDown}
        autoFocus={autoFocus}
        required={required}
        autoComplete="off"
        spellCheck={false}
      />

      {isOpen && suggestions.length > 0 && (
        <div className={styles.autocompleteDropdown} role="listbox">
          <div className={styles.autocompleteHeader}>
            <span>Saran Username ({suggestions.length})</span>
            {loading && <span className={styles.autocompleteLoadingText}>Mencari...</span>}
          </div>
          {suggestions.map((buyer, idx) => {
            const isHighlight = idx === highlightedIndex;
            return (
              <div
                key={`sugg-${buyer.username}`}
                className={`${styles.autocompleteItem} ${isHighlight ? styles.autocompleteItemActive : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(buyer);
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                role="option"
                aria-selected={isHighlight}
              >
                <div className={styles.autocompleteUserWrap}>
                  <span className={styles.autocompleteUsername}>@{buyer.username}</span>
                  {buyer.name && (
                    <span className={styles.autocompleteCustomerName}>• {buyer.name}</span>
                  )}
                </div>

                {buyer.whatsappNumber ? (
                  <span className={styles.autocompleteWaPill} title="Nomor WhatsApp tersimpan tersedia">
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347zM12.05 21.785h-.005a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884zm8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                    </svg>
                    <span>{formatDisplayPhone(buyer.whatsappNumber)}</span>
                  </span>
                ) : (
                  <span className={styles.autocompleteNoWaPill}>Belum ada WA</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
