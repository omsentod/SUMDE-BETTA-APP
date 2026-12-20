import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions';
import { buildFinanceOverview, parseFinanceDateRange } from '@/lib/finance';

export async function GET(request) {
  try {
    await requirePermission(request, 'finance:view');
    const { searchParams } = new URL(request.url);
    const { from, to } = parseFinanceDateRange(searchParams);

    const overview = await buildFinanceOverview(from, to);
    return NextResponse.json(overview);
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memuat ringkasan keuangan.' },
      { status: error.status || 500 }
    );
  }
}
