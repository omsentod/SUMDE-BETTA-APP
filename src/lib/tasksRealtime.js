import prisma from '@/lib/prisma';
import { isEnabled, publishToUser } from '@/lib/ably';

/**
 * Broadcasts a best-effort Ably real-time sync signal (`tasks:sync`) on each
 * active internal staff member's isolated `user:<id>` channel.
 * Never throws or blocks callers if Ably is unconfigured or unreachable.
 */
export async function broadcastTasksSync(domain = 'tasks', action = 'updated') {
  if (!isEnabled()) return;

  try {
    const internalUsers = await prisma.user.findMany({
      where: { role: { not: 'customer' } },
      select: { id: true },
    });

    if (internalUsers.length === 0) return;

    const payload = {
      domain,
      action,
      ts: Date.now(),
    };

    await Promise.allSettled(
      internalUsers.map((u) => publishToUser(u.id, 'tasks:sync', payload))
    );
  } catch (err) {
    console.warn('[TasksRealtime] Gagal broadcast Ably:', err?.message || err);
  }
}
