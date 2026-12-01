import { getHomeBannerAndPopupData } from '@/lib/events';
import CatalogHome from './CatalogHome';

export const dynamic = 'force-dynamic';

export default async function Page() {
    const { initialEvents, initialPopup, initialServerTime } = await getHomeBannerAndPopupData();

    return (
        <CatalogHome
            initialEvents={initialEvents}
            initialPopup={initialPopup}
            initialServerTime={initialServerTime}
        />
    );
}
