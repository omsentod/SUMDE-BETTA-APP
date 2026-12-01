import { Suspense } from 'react';
import ScheduleFormClient from '../ScheduleFormClient';

export default function NewSchedulePage() {
  return (
    <Suspense fallback={null}>
      <ScheduleFormClient mode="create" />
    </Suspense>
  );
}
