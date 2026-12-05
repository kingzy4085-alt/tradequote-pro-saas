import { redirect } from "next/navigation";
import { Alert, PageHeader } from "@/components/ui";
import { COMPANY_PROFILE_COLUMNS } from "@/lib/company";
import { getPageContext } from "@/lib/context";
import { loadLetterhead, type LetterheadCompany } from "@/lib/print";
import { PROJECT_MONEY_RANK, withCompanyRates } from "@/lib/project-money";
import { hasRank } from "@/lib/roles";
import CompanyForm, { type Profile } from "./company-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Company · Scope Iron Pro" };

export default async function CompanyPage() {
  const result = await getPageContext();
  if (result.status === "no-company") redirect("/onboarding");
  if (result.status !== "ok") redirect("/login");
  const { ctx } = result;
  const fallbackProfile: Record<string, unknown> = { name: ctx.company.name, province: ctx.company.province };
  let loadWarning: string | null = null;
  let profileData: Record<string, unknown> = fallbackProfile;
  let letterhead: LetterheadCompany = { name: ctx.company.name };

  try {
    const [companyRes, lh] = await Promise.all([
      ctx.supabase.from("companies").select(COMPANY_PROFILE_COLUMNS).eq("id", ctx.company.id).maybeSingle(),
      loadLetterhead(ctx).catch(() => ({ name: ctx.company.name } as LetterheadCompany)),
    ]);
    letterhead = lh;
    if (companyRes.error) {
      loadWarning = companyRes.error.message || "Could not load saved company fields; showing defaults.";
    } else if (companyRes.data) {
      profileData = { ...fallbackProfile, ...(companyRes.data as Record<string, unknown>) };
    }
    const full = await withCompanyRates(ctx.supabase, ctx.role, profileData);
    if ("profile" in full && full.profile && typeof full.profile === "object") {
      profileData = { ...profileData, ...(full.profile as Record<string, unknown>) };
    } else if ("error" in full && full.error) {
      loadWarning = loadWarning ?? (full.error.message || "Default labour and markup rates could not be loaded.");
    }
  } catch (err) {
    loadWarning = err instanceof Error ? err.message : "Could not load all company settings.";
  }

  const canEdit = hasRank(ctx.role, 4);
  const safeInitial: Profile = {
    name: typeof profileData.name === "string" && profileData.name.trim() ? profileData.name : ctx.company.name,
    province: typeof profileData.province === "string" && profileData.province.trim() ? profileData.province : ctx.company.province,
    contact: (profileData.contact as string | null | undefined) ?? null,
    phone: (profileData.phone as string | null | undefined) ?? null,
    email: (profileData.email as string | null | undefined) ?? null,
    address: (profileData.address as string | null | undefined) ?? null,
    tax_number: (profileData.tax_number as string | null | undefined) ?? null,
    default_markup: (profileData.default_markup as number | string | null | undefined) ?? null,
    default_tax: (profileData.default_tax as number | string | null | undefined) ?? null,
    default_labour_rate: (profileData.default_labour_rate as number | string | null | undefined) ?? null,
    default_terms: (profileData.default_terms as string | null | undefined) ?? null,
    overtime_multiplier: (profileData.overtime_multiplier as number | string | null | undefined) ?? null,
    default_holdback_pct: (profileData.default_holdback_pct as number | string | null | undefined) ?? null,
  };

  return (
    <>
      <PageHeader title="Company" subtitle="Your company details and estimating defaults, shown on proposals." back={{ href: "/", label: "Back to Command Center" }} />
      {loadWarning && <Alert tone="info">{loadWarning}</Alert>}
      <CompanyForm
        initial={safeInitial}
        canEdit={canEdit}
        canSeeRates={hasRank(ctx.role, PROJECT_MONEY_RANK)}
        logo={{ url: letterhead.logo_url ?? null, hasLogo: !!letterhead.logo_path, canChange: canEdit && ctx.canWrite, lapsed: canEdit && !ctx.canWrite }}
      />
    </>
  );
}


