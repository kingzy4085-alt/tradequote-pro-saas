import RecordPage from '@/components/record-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tailgate Meeting · Scope Iron Pro' };

export default async function TailgateLogPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <RecordPage slug="tailgate-logs" id={params.id} />;
}
