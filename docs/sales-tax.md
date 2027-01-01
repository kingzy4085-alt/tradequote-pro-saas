# Sales tax on the Scope Iron Pro subscription

This is the tax Scope Iron charges its own customers. It has nothing to do with the tax on a customer's
estimates and invoices.

## How it is switched on

Two settings in Vercel, blank today:

| Setting | What goes in it |
| --- | --- |
| `GST_HST_NUMBER` | The GST/HST number from CRA, like `123456789RT0001` |
| `SK_PST_NUMBER` | The Saskatchewan PST vendor licence number from SETS, 7 digits |

Both blank: checkout adds no tax and every price reads "$299 CAD a month".

Either one set: the next deploy turns on Stripe's automatic tax at checkout, asks for a billing address,
prints the numbers on every invoice, and changes every price on the site and in the emails to
"$299 CAD a month + tax". It is one build, so the wording and the charge cannot disagree. A mistyped
number stops the build. If Stripe does not have the same number, checkout stops instead of charging tax
without it.

Stripe also collects nothing in a province until that tax is registered in Stripe. There are no
registrations today.

## Going live, in this order

Kyle supplies the numbers and says yes to each change. Everything here is a live change.

1. Set the product's tax code to software as a service, business use (`txcd_10103001`).
2. Add the numbers to Stripe as the account's own tax IDs: types `ca_gst_hst` and `ca_pst_sk`.
3. Add the registrations in Stripe, each from the date its number takes effect: Canada `standard`
   (GST/HST), and Canada `province_standard` with province `SK`.
4. Set the two settings in Vercel (Production), then redeploy.
5. Check before anyone pays: preview an invoice for a Saskatchewan, an Alberta and an Ontario address,
   then open a real checkout and close it without paying.
6. Edit the scheduled social posts and directory listings that say "$299 CAD a month".

To undo: blank both settings and redeploy. Checkout stops adding tax to new subscriptions. Subscriptions
already started keep theirs.

## What a customer should see on $299

| Billing address | Tax | Total |
| --- | --- | --- |
| Saskatchewan | GST 5% $14.95 and PST 6% $17.94 | $331.89 |
| Alberta | GST 5% $14.95 | $313.95 |
| Ontario | HST 13% $38.87 | $337.87 |
| New Brunswick, Newfoundland and Labrador, PEI | HST 15% $44.85 | $343.85 |
| Nova Scotia | HST 14% $41.86 | $340.86 |
| BC, Manitoba, Quebec | GST 5% $14.95 only, see below | $313.95 |

## BC, Manitoba and Quebec need their own registrations

GST/HST plus Saskatchewan PST does not cover these three. Stripe adds only GST there until the province is
registered with that province and then added in Stripe. Ask an accountant about timing. Checked against the
official pages on 2027-01-01:

- **BC, 7% PST:** software is taxable. A seller elsewhere in Canada who solicits BC customers, by email or
  targeted ads for example, must register whatever the amount. Otherwise the line is $10,000 of BC sales in
  12 months, which is three customers.
- **Manitoba, 7% RST:** SaaS has been taxable since 2026-01-01, for sellers outside the province too. There
  is a $30,000 small-business exception. Whether it covers an out-of-province SaaS seller is not confirmed.
- **Quebec, 9.975% QST:** the app is not sold in Quebec.

## Trials and existing subscriptions

- The free trial is kept in the app, with no card and no Stripe subscription. Tax first applies when a
  company subscribes.
- Nothing is charged back. Stripe never changes an invoice that is already final.
- A company that subscribed before the switch keeps paying $299 with no tax until its subscription is
  updated. Update it with `automatic_tax[enabled]=true`, `invoice_settings[account_tax_ids]` and
  `proration_behavior=none`, so the next invoice is the first with tax, and tell the customer first.
- If a renewal has an address Stripe cannot place, Stripe charges $299 without tax and turns automatic tax
  off for that subscription. Before each return, list active subscriptions with automatic tax off and fix them.

## Filing

Stripe works out and records the tax. It does not file these returns.

Stripe Dashboard, Tax, then Export transactions. Choose the period and the **Itemized** export. It has the
province (`state_code`), the kind of tax (`tax_type`: gst, hst or pst), the sale before tax and the tax.

- **GST/HST return (CRA):** add up the gst and hst rows for every province. Line 103 is one total.
- **PST return (SETS):** add up the pst rows for SK. File even when it is zero.
- **HST by province:** group by province. Ontario HST can show as a federal row and a provincial row; add them.
- The **Summarized** export has totals for each place but not the kind of tax.

Stripe Tax costs 0.5% of each sale in a place with a registration, about $1.50 on $299. No monthly fee, and
nothing while there are no registrations.
