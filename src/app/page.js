import { getActivePromoEvents } from '@/lib/events';
import CatalogHome from './CatalogHome';

export const dynamic = 'force-dynamic';

export default async function Page() {
    const initialEvents = await getActivePromoEvents();
    return <CatalogHome initialEvents={initialEvents} />;
}
