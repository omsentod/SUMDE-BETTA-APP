import RackFormClient from '../RackFormClient';

export default async function RackDetailPage({ params }) {
  const { id } = await params;
  return <RackFormClient mode="edit" rackId={id} />;
}
