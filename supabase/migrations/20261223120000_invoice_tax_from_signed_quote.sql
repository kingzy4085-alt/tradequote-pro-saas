-- A new invoice takes its tax from the job's signed estimate, and falls back to the company's
-- defaults. That only works when the column itself has no default of its own: an older schema
-- gave invoices.tax_pct a fixed 5 and holdback_pct a fixed 0, which filled every new invoice before
-- guard_invoice could look anything up, so an invoice for a 14% HST quote came out at 5%.
-- Existing invoices keep the tax they have; only new ones change. Safe to run again.
alter table public.invoices alter column tax_pct drop default;
alter table public.invoices alter column holdback_pct drop default;
