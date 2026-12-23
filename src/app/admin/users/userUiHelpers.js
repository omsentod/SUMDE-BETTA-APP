export const formatIDR = (value) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(value || 0);

export function formatPhoneDisplay(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/[^0-9]/g, '');
  if (digits.length >= 10) {
    return digits.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
  }
  return phone;
}

export function getWhatsAppUrl(phone, name, customMessage) {
  if (!phone) return null;
  const digits = String(phone).replace(/[^0-9]/g, '');
  if (!digits) return null;
  const cleanNumber = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
    ? digits
    : `62${digits}`;
  const text = encodeURIComponent(
    customMessage ||
      `Halo ${name || 'Kak'}, kami dari tim SUMDE BETTA ingin mengonfirmasi terkait pesanan dan akun Anda.`
  );
  return `https://wa.me/${cleanNumber}?text=${text}`;
}

/**
 * Sets CSS custom properties via DOM ref callback so JSX avoids inline style objects.
 */
export function applyCssVars(vars) {
  return (el) => {
    if (!el || !vars) return;
    for (const [key, val] of Object.entries(vars)) {
      if (val != null) {
        el.style.setProperty(key, String(val));
      }
    }
  };
}
