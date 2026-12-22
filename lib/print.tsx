import type { ReactNode } from 'react';
import { ScopeIronMark } from '@/components/brand-logo';
import { COMPANY_LOGOS_BUCKET, LOGO_URL_SECONDS } from '@/lib/company-logo';
import type { AppContext } from '@/lib/context';

// Columns of the companies row that print pages show. Only what a client may see.
const LETTERHEAD_COLUMNS = 'name, province, contact, phone, email, address, tax_number, default_terms';

export interface LetterheadCompany {
  name: string;
  province?: string | null;
  contact?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  /** GST/HST registration number. A Canadian customer needs it on an invoice to claim the tax back. */
  tax_number?: string | null;
  default_terms?: string | null;
  /** Where the logo is kept in private storage. Pages show it through logo_url, never this path. */
  logo_path?: string | null;
  /** A short-lived signed link to the logo, set by loadLetterhead when the company has one. */
  logo_url?: string | null;
}

/** A link to the logo that works for a few minutes, or null. A missing file or a storage outage only leaves the logo off. */
async function signedLogoUrl(ctx: Pick<AppContext, 'supabase'>, path: string): Promise<string | null> {
  try {
    const { data, error } = await ctx.supabase.storage.from(COMPANY_LOGOS_BUCKET).createSignedUrl(path, LOGO_URL_SECONDS);
    if (error || !data?.signedUrl) {
      if (error) console.error('Could not sign the company logo link', error);
      return null;
    }
    return data.signedUrl;
  } catch (err) {
    console.error('Could not sign the company logo link', err);
    return null;
  }
}

/**
 * Reads the company details for a print page, as the signed-in user, with a short-lived link to the
 * logo when there is one. Falls back to the name already in the session. The logo is extra: if it
 * can't be read or signed, the page prints without it.
 */
export async function loadLetterhead(ctx: Pick<AppContext, 'supabase' | 'company'>): Promise<LetterheadCompany> {
  const companies = () => ctx.supabase.from('companies');
  let { data, error } = await companies().select(`${LETTERHEAD_COLUMNS}, logo_path`).eq('id', ctx.company.id).maybeSingle();
  // A database the logo migration hasn't reached yet still prints the rest of the letterhead
  if (error) ({ data } = await companies().select(LETTERHEAD_COLUMNS).eq('id', ctx.company.id).maybeSingle());
  const company = (data as LetterheadCompany | null) ?? { name: ctx.company.name };
  if (!company.logo_path) return company;
  return { ...company, logo_url: await signedLogoUrl(ctx, company.logo_path) };
}

/** Only a plausible registration number prints. A profile typed as "yes" must never reach a client document as "GST/HST No. yes". */
export function printableTaxNumber(value: unknown): string | null {
  const text = String(value ?? '').trim();
  return (text.match(/\d/g) ?? []).length >= 5 ? text : null;
}

/**
 * A faint logo watermark behind every client document (estimate, proposal,
 * invoice, change order, record print, client portal). The company's own
 * uploaded logo wins; without one, the Scope Iron Pro mark stands in.
 * Fixed positioning repeats it on every printed page; it never takes clicks
 * and stays light enough to read straight through.
 */
export function DocumentWatermark({ company }: { company: LetterheadCompany }) {
  return (
    <div
      aria-hidden
      data-testid="document-watermark"
      className="pointer-events-none fixed inset-0 z-0 grid select-none place-items-center overflow-hidden [print-color-adjust:exact] [-webkit-print-color-adjust:exact]"
    >
      <div className="-rotate-[18deg] opacity-[0.14] [print-color-adjust:exact] [-webkit-print-color-adjust:exact] print:opacity-[0.18]">
        {company.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link to private storage
          <img src={company.logo_url} alt="" className="w-[420px] max-w-[72vw] object-contain [print-color-adjust:exact] [-webkit-print-color-adjust:exact]" />
        ) : (
          <ScopeIronMark className="h-[320px] w-[320px] max-w-[72vw] [print-color-adjust:exact] [-webkit-print-color-adjust:exact]" />
        )}
      </div>
    </div>
  );
}

/** A quiet credit at the foot of estimates and proposals. No referrer: the address of a shared proposal is its key. */
export function PoweredBy() {
  return (
    <p className="relative z-10 mt-10 border-t border-gray-200 pt-3 text-center text-xs text-gray-500 break-inside-avoid print:mt-2 print:break-before-avoid print:border-0 print:pt-0 print:text-[10px] print:leading-tight">
      <a href="https://scopeiron.ca" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:underline">
        <ScopeIronMark className="h-4 w-4" />
        Powered by Scope Iron Pro
      </a>
    </p>
  );
}

/** The top of every printed document: company on the left; document name and any dates on the right. */
export function Letterhead({ company, document, children }: { company: LetterheadCompany; document: string; children?: ReactNode }) {
  return (
    <>
      <DocumentWatermark company={company} />
      <header className="relative z-10 flex justify-between gap-6 border-b-[3px] border-slate-900 pb-5 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        <span aria-hidden className="absolute -bottom-[3px] left-0 h-[3px] w-24 bg-amber-500" />
        <div>
          {company.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link to private storage
            <img src={company.logo_url} alt="" className="mb-3 h-16 w-auto max-w-[240px] object-contain object-left" />
          )}
          <h1 className="text-2xl font-bold text-black">{company.name}</h1>
          {company.address && <p>{company.address}</p>}
          <p>{[company.contact, company.phone, company.email].filter(Boolean).join(' · ')}</p>
          {printableTaxNumber(company.tax_number) && <p>{`GST/HST No. ${printableTaxNumber(company.tax_number)}`}</p>}
        </div>
        <div className="text-right">
          <p className="text-xl font-bold text-black uppercase tracking-wide">{document}</p>
          {children}
        </div>
      </header>
    </>
  );
}
