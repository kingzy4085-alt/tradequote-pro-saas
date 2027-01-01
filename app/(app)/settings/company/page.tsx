import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { COMPANY_PROFILE_COLUMNS } from '@/lib/company';
import { getPageContext } from '@/lib/context';
import { env } from '@/lib/env';
import { loadLetterhead } from '@/lib/print';
import { PROJECT_MONEY_RANK, withCompanyRates } from '@/lib/project-money';
import { remindersEnabled } from '@/lib/proposal-follow-ups';
import { hasRank } from '@/lib/roles';
import CompanyForm, { type Profile } from './company-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Company · Scope Iron Pro' };

export default async function CompanyPage() {
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  const [{ data }, letterhead, reminders] = await Promise.all([ctx.supabase.from('companies').select(COMPANY_PROFILE_COLUMNS).eq('id', ctx.company.id).maybeSingle(), loadLetterhead(ctx), env.proposalLinkSecret() ? remindersEnabled(ctx.supabase, ctx.company.id) : null]);
  const full = await withCompanyRates(ctx.supabase, ctx.role, data ?? { name: ctx.company.name, province: ctx.company.province });
  if ('error' in full) throw new Error('Could not load the company profile.');
  const canEdit = hasRank(ctx.role, 4);

  return (
    <>
      <PageHeader title="Company" subtitle="Your company details and estimating defaults, shown on proposals." back={{ href: '/', label: 'Back to Command Center' }} />
      <CompanyForm
        initial={full.profile as Profile}
        reminders={reminders}
        canEdit={canEdit}
        canSeeRates={hasRank(ctx.role, PROJECT_MONEY_RANK)}
        logo={{ url: letterhead.logo_url ?? null, hasLogo: !!letterhead.logo_path, canChange: canEdit && ctx.canWrite, lapsed: canEdit && !ctx.canWrite }}
      />
    </>
  );
}
