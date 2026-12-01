import CatalogDetailClient from './CatalogDetailClient';

export default async function CatalogDetailPage({ params }) {
  const { id } = await params;
  return <CatalogDetailClient productId={id} />;
}
