import { Suspense } from 'react';
import ScheduleFormClient from '../ScheduleFormClient';

export default async function EditSchedulePage({ params }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <ScheduleFormClient mode="edit" scheduleId={id} />
    </Suspense>
  );
}
