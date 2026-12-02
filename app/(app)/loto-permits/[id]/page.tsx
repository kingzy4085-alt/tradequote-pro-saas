import RecordPage from '@/components/record-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LOTO Permit · Scope Iron Pro' };

export default async function LotoPermitPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <RecordPage slug="loto-permits" id={params.id} />;
}
