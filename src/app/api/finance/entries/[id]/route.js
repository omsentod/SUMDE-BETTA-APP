import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';

export async function DELETE(request, { params }) {
  try {
    await requirePermission(request, 'finance:expenses');
    const { id } = await params;

    const existing = await prisma.financeEntry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Catatan kas tidak ditemukan.' }, { status: 404 });
    }

    await prisma.financeEntry.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal menghapus catatan kas.' },
      { status: error.status || 500 }
    );
  }
}
