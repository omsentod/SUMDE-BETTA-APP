import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requirePermission } from '@/lib/permissions';

export async function PATCH(request, { params }) {
  try {
    await requirePermission(request, 'finance:accounts');
    const { id } = await params;

    const existing = await prisma.financeAccount.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Akun kas tidak ditemukan.' }, { status: 404 });
    }

    const body = await request.json();
    const data = {};

    if (body.name !== undefined) {
      const name = String(body.name || '').trim().slice(0, 100);
      if (!name) {
        return NextResponse.json({ error: 'Nama akun tidak boleh kosong.' }, { status: 400 });
      }
      data.name = name;
    }

    if (body.openingBalance !== undefined) {
      const val = Number(body.openingBalance);
      if (!Number.isFinite(val)) {
        return NextResponse.json({ error: 'Nominal saldo awal tidak valid.' }, { status: 400 });
      }
      data.openingBalance = Math.round(val);
    }

    if (body.notes !== undefined) {
      data.notes = body.notes ? String(body.notes).trim().slice(0, 500) : null;
    }

    if (body.isArchived !== undefined) {
      if (existing.isSystem && body.isArchived) {
        return NextResponse.json({ error: 'Akun sistem bawaan tidak boleh diarsipkan.' }, { status: 400 });
      }
      data.isArchived = Boolean(body.isArchived);
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Tidak ada data yang diperbarui.' }, { status: 400 });
    }

    const account = await prisma.financeAccount.update({
      where: { id },
      data,
    });

    return NextResponse.json({ account });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal memperbarui akun kas.' },
      { status: error.status || 500 }
    );
  }
}
