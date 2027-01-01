# Estimate templates

"Start from template" on the Estimates page opens a draft estimate with starting prices on its lines.

## What it does

- **Built-in jobs** live in `lib/estimate-templates.ts`: 200 A service, panel swap, basement rough-in, hot tub circuit, EV charger, and shop or garage wiring. They are code, so nobody can edit them in the app.
- **A company's own templates** are saved assemblies with the reserved category `Job template`. "Save as template" in the estimate editor makes one. They are changed and deleted on the Assemblies page. There is no separate table.
- `POST /api/estimates/from-template` takes `{ "seed": "hot-tub" }` or `{ "template": "<assembly id>" }` and nothing else. Project managers and up can use it while the company's trial or subscription is active.

What the new estimate gets:

| | Built-in job | Company template |
|---|---|---|
| Lines | Cost book codes, at the company's saved price first, then the reference price for its province | A copy, at the costs saved in the template |
| Labour rate | The company's, or the province's suggested rate if it has none | Same |
| Markup, tax, terms | The company's defaults | Same |
| Scope of work | The job's own text, which carries over to the proposal | Blank |

New companies start on their province's sales tax instead of 5%. Companies that already existed keep the rate they had.

## Adding a built-in job for another trade

Add an entry to `ESTIMATE_SEEDS`. The page shows a heading for each trade that has one.

1. Set `trade` (`electrical`, `plumbing`, `hvac` or `carpentry`) and the `labourClass` that does most of the work.
2. Give it either a public quote tool's job (`job` and `size`, plus any `extra` lines) or its own `lines` of cost book codes and quantities.
3. For hours with no cost book code, use a line with a description ending in "(labour only)". For a part the cost book cannot price, use `unpriced('Teck connectors')`: "Create proposal" warns while it is still $0. Don't put a part the job needs under "Not included" instead, and don't write "add your price" in it: the client sees the line.
4. Write the `scope`. The client reads it, so make no claims about code or inspections, and leave out quantities, because people edit them.
5. The $0 permit line is added for electrical jobs only. List one yourself for other trades.
6. Run `npx vitest run tests/estimate-templates.test.ts`, and add the new price to the price check there.

## Limits

- A company template holds up to 200 lines, and its name must differ from the company's other assemblies.
- It keeps no scope, client, rates or markup.
- Changing its category on the Assemblies page turns it back into an ordinary assembly.
- Job templates are left out of the price list the voice estimate uses, and they do not stop a company loading the starter assemblies.
- The quantities are a starting point. The cost book has no price for a 50 A GFCI breaker or spa panel, Teck connectors, flexible conduit, service mast parts, ground plates, load management, or permit and utility fees.
