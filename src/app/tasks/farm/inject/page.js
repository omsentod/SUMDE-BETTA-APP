import { Suspense } from 'react';
import InjectFormClient from './InjectFormClient';

export default function InjectStockPage() {
  return (
    <Suspense fallback={null}>
      <InjectFormClient />
    </Suspense>
  );
}
