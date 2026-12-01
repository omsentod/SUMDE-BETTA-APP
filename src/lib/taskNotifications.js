import { createNotification } from '@/lib/notification';
import { extractAssignedUsersFromRecord } from '@/lib/taskValidation';

/**
 * Best-effort notification fanout to all assigned individual PIC users on a task.
 * Never throws so task creation/updates/order automation cannot fail if push/Ably fails.
 */
export async function notifyTaskAssignees({
  task,
  assignedUsers,
  type = 'task.assigned',
  title,
  body,
  link,
  excludeUserId = null,
  overwriteType = false,
}) {
  try {
    const list =
      Array.isArray(assignedUsers) && assignedUsers.length > 0
        ? assignedUsers
        : extractAssignedUsersFromRecord(task);

    const targetIds = Array.from(
      new Set(
        list
          .map((u) => (typeof u === 'string' ? u : u?.id))
          .filter(
            (id) =>
              id &&
              !String(id).startsWith('staff-') &&
              (!excludeUserId || id !== excludeUserId)
          )
      )
    );

    if (targetIds.length === 0) return;

    const taskLink = link || (task?.id ? `/tasks/${task.id}` : '/tasks');
    const finalTitle = title || `Tugas Baru: ${task?.title || 'Operasional'}`;
    const finalBody =
      body ||
      `${task?.dueDate || 'Jadwal kerja'} • ${task?.location || 'Farm & Area Kerja'}`;

    await Promise.allSettled(
      targetIds.map((userId) =>
        createNotification({
          userId,
          type,
          title: finalTitle,
          body: finalBody,
          link: taskLink,
          overwriteType,
        })
      )
    );
  } catch (err) {
    console.warn('[TaskNotifications] Fanout skipped:', err?.message || err);
  }
}
