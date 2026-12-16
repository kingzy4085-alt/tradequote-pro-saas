import RecordPage from '@/components/record-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tailgate Meeting · Scope Iron Pro' };

export default async function TailgateLogPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <RecordPage slug="tailgate-logs" id={resolvedParams.id} />;
}
