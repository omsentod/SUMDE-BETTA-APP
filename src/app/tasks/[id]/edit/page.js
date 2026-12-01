'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import TaskFormPageClient from '../../TaskFormPageClient';

function EditTaskPageInner() {
  const { id } = useParams();
  return <TaskFormPageClient mode="edit" taskId={id} />;
}

export default function EditTaskPage() {
  return (
    <Suspense fallback={null}>
      <EditTaskPageInner />
    </Suspense>
  );
}
