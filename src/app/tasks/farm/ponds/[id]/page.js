import PondFormClient from '../PondFormClient';

export default async function PondDetailPage({ params }) {
  const { id } = await params;
  return <PondFormClient mode="edit" pondId={id} />;
}
