export const LEGACY_DIVISION_LABELS = {
  BREEDER: 'Breeder & Produksi',
  FARM_KEEPER: 'Penjaga Stok Farm (QC)',
  STORE: 'Gudang & Packing',
  INVENTORY: 'Kartu Stok & Logistik',
  FARM_CARE: 'Farm Care & Kolam',
};

export function computeInitials(name) {
  if (typeof name !== 'string') return 'TF';
  const clean = name.trim().slice(0, 80);
  if (!clean) return 'TF';
  return clean
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function applyRoleColorRef(color) {
  return (el) => {
    if (!el) return;
    if (color) {
      el.style.setProperty('--role-color', color);
    } else {
      el.style.removeProperty('--role-color');
    }
  };
}
