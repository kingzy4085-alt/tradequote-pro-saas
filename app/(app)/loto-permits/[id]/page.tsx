import RecordPage from '@/components/record-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LOTO Permit · ScopeIron' };

export default async function LotoPermitPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <RecordPage slug="loto-permits" id={resolvedParams.id} />;
}
