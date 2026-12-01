'use client';

import styles from './farm.module.css';

/**
 * Shared matcher for filtering farm records (breeding, ponds, racks, catalog)
 * by selected Jenis (subCategoryId) and Sub-Kategori (productCategoryId).
 */
export function matchesFarmHierarchyFilter(item, selectedSpeciesId, selectedCategoryId, liveSpecies = []) {
  if (!item) return false;

  if (selectedSpeciesId !== 'ALL') {
    const speciesObj = liveSpecies.find((s) => s.id === selectedSpeciesId);
    const matchById = item.subCategoryId === selectedSpeciesId;
    const matchByName =
      speciesObj &&
      String(item.speciesName || item.subCategoryName || '').trim().toLowerCase() ===
        speciesObj.name.trim().toLowerCase();
    if (!matchById && !matchByName) return false;
  }

  if (selectedCategoryId !== 'ALL') {
    const speciesObj = liveSpecies.find((s) => s.id === selectedSpeciesId);
    const catObj = speciesObj?.categories?.find((c) => c.id === selectedCategoryId);
    const matchCatId = item.productCategoryId === selectedCategoryId;
    const targetName = catObj?.name?.trim().toLowerCase();
    const matchCatText =
      targetName &&
      [item.productCategoryName, item.formType, item.form, item.category]
        .filter(Boolean)
        .some((v) => String(v).trim().toLowerCase() === targetName);
    if (!matchCatId && !matchCatText) return false;
  }

  return true;
}

export default function FarmHierarchyFilter({
  liveSpecies = [],
  selectedSpeciesId = 'ALL',
  onSpeciesChange,
  selectedCategoryId = 'ALL',
  onCategoryChange,
}) {
  if (!Array.isArray(liveSpecies) || liveSpecies.length === 0) return null;

  const activeSpecies = liveSpecies.find((s) => s.id === selectedSpeciesId) || null;
  const subCategories = activeSpecies?.categories || [];

  return (
    <div className={styles.hierarchyFilterWrap}>
      <div className={styles.hierarchyFilterRow} role="group" aria-label="Filter Jenis Ikan">
        <button
          type="button"
          className={`${styles.hierarchyChip} ${selectedSpeciesId === 'ALL' ? styles.hierarchyChipActive : ''}`}
          onClick={() => {
            onSpeciesChange('ALL');
            onCategoryChange('ALL');
          }}
        >
          Semua Jenis
        </button>
        {liveSpecies.map((sp) => {
          const active = selectedSpeciesId === sp.id;
          return (
            <button
              key={sp.id}
              type="button"
              className={`${styles.hierarchyChip} ${active ? styles.hierarchyChipActive : ''}`}
              onClick={() => {
                onSpeciesChange(sp.id);
                onCategoryChange('ALL');
              }}
            >
              {sp.name}
            </button>
          );
        })}
      </div>

      {activeSpecies && subCategories.length > 0 && (
        <div className={styles.hierarchyFilterRow} role="group" aria-label="Filter Sub-Kategori">
          <button
            type="button"
            className={`${styles.hierarchySubChip} ${selectedCategoryId === 'ALL' ? styles.hierarchySubChipActive : ''}`}
            onClick={() => onCategoryChange('ALL')}
          >
            Semua {activeSpecies.name}
          </button>
          {subCategories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={`${styles.hierarchySubChip} ${active ? styles.hierarchySubChipActive : ''}`}
                onClick={() => onCategoryChange(cat.id)}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
