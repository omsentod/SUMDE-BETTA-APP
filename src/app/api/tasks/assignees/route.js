import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireInternalStaff } from '@/lib/permissions';
import { computeInitials, handleTaskApiError } from '@/lib/taskValidation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    await requireInternalStaff(request);

    const [roles, users] = await Promise.all([
      prisma.role.findMany({
        where: { slug: { not: 'customer' } },
        select: {
          id: true,
          name: true,
          slug: true,
          color: true,
          permissions: true,
        },
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      }),
      prisma.user.findMany({
        where: { role: { not: 'customer' } },
        select: {
          id: true,
          name: true,
          role: true,
          avatarUrl: true,
        },
        orderBy: [{ name: 'asc' }],
      }),
    ]);

    // Hanya role internal yang aktif (admin atau custom role dengan minimal 1 izin modul),
    // konsisten dengan guard di src/middleware.js dan src/app/tasks/layout.js.
    const activeRoles = roles.filter(
      (r) => r.slug === 'admin' || (Array.isArray(r.permissions) && r.permissions.length > 0)
    );

    const roleMap = new Map();
    for (const r of activeRoles) {
      roleMap.set(r.slug, r);
    }
    if (!roleMap.has('admin')) {
      roleMap.set('admin', {
        id: 'system-admin',
        name: 'Administrator',
        slug: 'admin',
        color: '#FF6B35',
        permissions: ['*'],
      });
    }

    const divisions = Array.from(roleMap.values()).map((r) => ({
      id: r.slug,
      label: r.name,
      color: r.color || (r.slug === 'admin' ? '#FF6B35' : '#3B82F6'),
    }));

    const assignees = users
      .filter((u) => u.role === 'admin' || roleMap.has(u.role))
      .map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        roleLabel: roleMap.get(u.role)?.name || (u.role === 'admin' ? 'Administrator' : u.role),
        avatarUrl: u.avatarUrl || null,
        initial: computeInitials(u.name),
      }));

    return NextResponse.json({ assignees, divisions });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks/assignees');
  }
}
