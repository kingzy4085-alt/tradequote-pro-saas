import RecordPage from '@/components/record-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Safety Inspection · Scope Iron Pro' };

export default async function SafetyInspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <RecordPage slug="safety-inspections" id={resolvedParams.id} />;
}
