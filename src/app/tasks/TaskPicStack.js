'use client';

import UserAvatar from '@/components/UserAvatar';
import { formatPicSummaryLabel } from '@/lib/taskValidation';
import tasksStyles from './tasks.module.css';
import subpageStyles from './subpage.module.css';

function normalizeUsers(users, fallbackUser) {
  if (Array.isArray(users) && users.length > 0) return users;
  if (fallbackUser) return [fallbackUser];
  return [];
}

export default function TaskPicStack({
  users = [],
  fallbackUser = null,
  size = 'xs',
  variant = 'inline', // 'inline' | 'chips'
  maxAvatars = 3,
}) {
  const list = normalizeUsers(users, fallbackUser);
  if (list.length === 0) {
    return <span className={tasksStyles.picName}>-</span>;
  }

  if (variant === 'chips') {
    return (
      <div className={subpageStyles.picChipList}>
        {list.map((person, idx) => (
          <div key={person.id || `${person.name}-${idx}`} className={subpageStyles.picChipItem}>
            <UserAvatar
              user={person}
              size={size}
              fallback={person.initial || 'TF'}
            />
            <div className={subpageStyles.picChipText}>
              <span className={subpageStyles.picChipName}>{person.name}</span>
              {(person.roleLabel || person.role) && (
                <span className={subpageStyles.picChipRole}>
                  {person.roleLabel || person.role}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  const visible = list.slice(0, maxAvatars);
  const overflowCount = Math.max(0, list.length - maxAvatars);
  const label = formatPicSummaryLabel(list, list[0]?.name || '-');
  const fullTooltip = list.map((u) => u.name).filter(Boolean).join(', ');

  return (
    <div className={tasksStyles.picStackGroup} title={fullTooltip}>
      <div className={tasksStyles.picStackAvatars}>
        {visible.map((person, idx) => (
          <div
            key={person.id || `${person.name}-${idx}`}
            className={tasksStyles.picStackAvatarItem}
          >
            <UserAvatar
              user={person}
              size={size}
              fallback={person.initial || 'TF'}
            />
          </div>
        ))}
        {overflowCount > 0 && (
          <span className={tasksStyles.picStackMoreBadge}>+{overflowCount}</span>
        )}
      </div>
      <span className={tasksStyles.picName}>{label}</span>
    </div>
  );
}
