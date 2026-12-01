import ProgramFormClient from '../ProgramFormClient';

export default async function BreedingProgramDetailPage({ params }) {
  const { id } = await params;
  return <ProgramFormClient mode="edit" programId={id} />;
}
