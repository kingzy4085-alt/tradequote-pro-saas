import RecordPage from '@/components/record-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Safety Inspection · Scope Iron Pro' };

export default async function SafetyInspectionPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <RecordPage slug="safety-inspections" id={params.id} />;
}
