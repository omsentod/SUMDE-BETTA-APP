'use client';

import { Suspense } from 'react';
import TaskFormPageClient from '../TaskFormPageClient';

export default function NewTaskPage() {
  return (
    <Suspense fallback={null}>
      <TaskFormPageClient mode="create" />
    </Suspense>
  );
}
