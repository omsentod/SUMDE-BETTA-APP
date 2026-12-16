import { buildPwaManifest } from '@/lib/pwaManifest';

// Web App Manifest — bikin situs bisa "Add to Home Screen" dan terbuka
// dalam mode standalone (tanpa address bar / toolbar browser).
// Next.js otomatis serve file ini di /manifest.webmanifest + inject <link rel="manifest">.
export default function manifest() {
  return buildPwaManifest({
    id: '/',
    name: 'SUMDE BETTA',
    description: 'Koleksi ikan cupang hias pilihan dan gallery eksklusif SUMDE BETTA.',
    startUrl: '/',
  });
}
