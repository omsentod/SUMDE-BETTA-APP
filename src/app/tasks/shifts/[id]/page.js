import ShiftFormClient from '../ShiftFormClient';

export default async function EditShiftPage({ params }) {
  const { id } = await params;
  return <ShiftFormClient mode="edit" shiftId={id} />;
}
