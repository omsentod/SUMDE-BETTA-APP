import { NextResponse } from 'next/server';
import { buildPwaManifest } from '@/lib/pwaManifest';

export const dynamic = 'force-static';

// Manifest PWA khusus untuk /tasks agar "Add to Home Screen" dari halaman task
// membuka langsung ke /tasks sebagai app terpisah, tanpa mengubah start_url toko utama (/).
export function GET() {
  const manifest = buildPwaManifest({
    id: '/tasks',
    name: 'SUMDE Tasks',
    description: 'Pusat Kontrol Operasional Harian Karyawan & Supervisi Farm SUMDE BETTA',
    startUrl: '/tasks',
  });

  return NextResponse.json(manifest, {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
    },
  });
}
