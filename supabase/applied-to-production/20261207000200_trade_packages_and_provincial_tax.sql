-- 20261207000200_trade_packages_and_provincial_tax.sql
-- Trade packages (10 per trade), provincial sales tax table, code references,
-- tool crib starter lists and safety document templates per trade.
-- Safe to run more than once. Prices and hours are STARTING POINTS: each company edits its own copy.
-- Tax rates: 2026, Canada, per CRA GST/HST table and provincial sites (checked Dec 2026). Not tax advice.

create table if not exists public.provincial_tax_rates (
  province_code text primary key,
  province_name text not null,
  gst_pct numeric not null default 0,
  pst_pct numeric not null default 0,
  hst_pct numeric not null default 0,
  tax_label text not null,
  effective_year int not null,
  source text,
  updated_at timestamptz not null default now()
);

create table if not exists public.trade_codes (
  trade text primary key check (trade in ('electrical','hvac','plumbing','carpentry','general')),
  code_reference text not null
);

create table if not exists public.trade_packages (
  code text primary key,
  trade text not null references public.trade_codes(trade),
  name text not null,
  why_it_sells text,
  sort int not null default 0
);

create table if not exists public.trade_package_lines (
  id uuid primary key default gen_random_uuid(),
  package_code text not null references public.trade_packages(code) on delete cascade,
  sort int not null default 0,
  description text not null,
  quantity numeric not null default 1,
  unit text not null default 'ea',
  material_unit_cost numeric not null default 0,
  labour_hours_per_unit numeric not null default 0
);

-- A company's own price/hours override for any default line
create table if not exists public.company_package_overrides (
  company_id uuid not null references public.companies(id) on delete cascade,
  line_id uuid not null references public.trade_package_lines(id) on delete cascade,
  material_unit_cost numeric,
  labour_hours_per_unit numeric,
  description text,
  primary key (company_id, line_id)
);

create table if not exists public.trade_tool_templates (
  trade text not null references public.trade_codes(trade),
  tool_name text not null,
  primary key (trade, tool_name)
);

create table if not exists public.trade_safety_templates (
  trade text not null references public.trade_codes(trade),
  document_name text not null,
  primary key (trade, document_name)
);

alter table public.companies add column if not exists province_code text references public.provincial_tax_rates(province_code) deferrable initially deferred;
alter table public.companies add column if not exists trades text[] not null default '{}';
alter table public.estimates add column if not exists trade text;
alter table public.estimates add column if not exists province_code text;

-- Security: reference tables are read-only to signed-in users; overrides are per company
alter table public.provincial_tax_rates enable row level security;
alter table public.trade_codes enable row level security;
alter table public.trade_packages enable row level security;
alter table public.trade_package_lines enable row level security;
alter table public.trade_tool_templates enable row level security;
alter table public.trade_safety_templates enable row level security;
alter table public.company_package_overrides enable row level security;

do $$
declare t text;
begin
  foreach t in array array['provincial_tax_rates','trade_codes','trade_packages','trade_package_lines','trade_tool_templates','trade_safety_templates']
  loop
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t||'_read', t);
  end loop;
end $$;

drop policy if exists company_package_overrides_rw on public.company_package_overrides;
create policy company_package_overrides_rw on public.company_package_overrides
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id() and public.company_can_write());


insert into public.provincial_tax_rates (province_code, province_name, gst_pct, pst_pct, hst_pct, tax_label, effective_year, source) values
  ('AB','Alberta',5,0,0,'GST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('BC','British Columbia',5,7,0,'GST+PST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('MB','Manitoba',5,7,0,'GST+RST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('NB','New Brunswick',0,0,15,'HST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('NL','Newfoundland and Labrador',0,0,15,'HST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('NS','Nova Scotia',0,0,14,'HST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('NT','Northwest Territories',5,0,0,'GST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('NU','Nunavut',5,0,0,'GST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('ON','Ontario',0,0,13,'HST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('PE','Prince Edward Island',0,0,15,'HST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('QC','Quebec',5,9.975,0,'GST+QST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('SK','Saskatchewan',5,6,0,'GST+PST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026'),
  ('YT','Yukon',5,0,0,'GST',2026,'CRA GST/HST rate table and provincial sites, checked Dec 2026')
on conflict (province_code) do update set gst_pct=excluded.gst_pct,pst_pct=excluded.pst_pct,hst_pct=excluded.hst_pct,tax_label=excluded.tax_label,effective_year=excluded.effective_year,source=excluded.source,updated_at=now();

insert into public.trade_codes (trade, code_reference) values ('carpentry','National Building Code of Canada Part 9 (edition adopted by your province)') on conflict (trade) do update set code_reference=excluded.code_reference;
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-DECK','carpentry','Composite deck (per 30 m²)','High-ticket summer job; framing and footing included',0) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-DECK';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-DECK',0,'Helical or concrete footings',8,'ea',144.95,1.5),
  ('CARP-DECK',1,'PT framing lumber',1,'lot',1932.67,30),
  ('CARP-DECK',2,'Composite decking',30,'m²',68.45,0.6),
  ('CARP-DECK',3,'Railing aluminum',15,'m',144.95,0.8);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-BASEMENT','carpentry','Basement development (per 70 m²)','Largest residential carpentry ticket',1) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-BASEMENT';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-BASEMENT',0,'Framing walls',50,'m',21.17,0.606),
  ('CARP-BASEMENT',1,'Insulation and vapour barrier',70,'m²',11.64,0.101),
  ('CARP-BASEMENT',2,'Drywall supply/hang/finish',180,'m²',7.41,0.236),
  ('CARP-BASEMENT',3,'Doors and trim',1,'lot',952.67,16.168);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-ADDITION','carpentry','Framed addition shell (per 25 m²)','Big ticket; shell to lock-up',2) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-ADDITION';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-ADDITION',0,'Floor system',25,'m²',155.82,0.6),
  ('CARP-ADDITION',1,'Wall framing and sheathing',1,'lot',9349.48,60),
  ('CARP-ADDITION',2,'Roof trusses and sheathing',1,'lot',10239.91,40),
  ('CARP-ADDITION',3,'Windows/doors install',1,'lot',0.0,16);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-KITCHEN','carpentry','Kitchen cabinet installation','Repeatable finish package',3) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-KITCHEN';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-KITCHEN',0,'Cabinet install (per box)',18,'ea',0.0,0.722),
  ('CARP-KITCHEN',1,'Crown/filler/panels',1,'lot',864.0,4.623),
  ('CARP-KITCHEN',2,'Hardware install',40,'ea',0.0,0.058);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-ROOF','carpentry','Asphalt shingle re-roof (per 25 squares)','High-ticket; tear-off and disposal included',4) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-ROOF';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-ROOF',0,'Tear-off and disposal',25,'sq',35.33,1),
  ('CARP-ROOF',1,'Underlayment and ice/water',25,'sq',43.18,0.3),
  ('CARP-ROOF',2,'Architectural shingles',25,'sq',109.92,1.2),
  ('CARP-ROOF',3,'Flashing, vents, drip edge',1,'lot',706.63,8);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-WINDOWS','carpentry','Window replacement (10 units)','Rebate-driven, repeatable',5) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-WINDOWS';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-WINDOWS',0,'Triple-pane windows',10,'ea',517.69,2.5),
  ('CARP-WINDOWS',1,'Trim, capping and sealant',10,'ea',54.81,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-STAIRS','carpentry','Custom staircase','High-margin specialty',6) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-STAIRS';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-STAIRS',0,'Stringers, treads, risers',1,'lot',4203.16,24),
  ('CARP-STAIRS',1,'Railing and balusters',1,'lot',3056.84,12);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-GARAGE','carpentry','Detached garage framing (24x24)','Large package with permit',7) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-GARAGE';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-GARAGE',0,'Slab/grade beam allowance',1,'lot',1434.48,0.0),
  ('CARP-GARAGE',1,'Wall framing and sheathing',1,'lot',1036.02,52.603),
  ('CARP-GARAGE',2,'Trusses, roof sheathing, shingles',1,'lot',1306.97,39.452),
  ('CARP-GARAGE',3,'Overhead door install',1,'ea',382.53,3.945);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-SIDING','carpentry','Siding replacement (per 150 m²)','Exterior high-ticket',8) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-SIDING';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-SIDING',0,'Remove existing siding',150,'m²',1.95,0.118),
  ('CARP-SIDING',1,'Housewrap and strapping',150,'m²',4.39,0.098),
  ('CARP-SIDING',2,'Vinyl/fibre cement siding',150,'m²',21.94,0.441),
  ('CARP-SIDING',3,'Trims and soffit/fascia',1,'lot',877.71,19.611);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('CARP-COMM-INT','carpentry','Commercial steel stud and drywall (per 100 m²)','Commercial interiors staple',9) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='CARP-COMM-INT';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('CARP-COMM-INT',0,'Steel stud framing',100,'m²',46.43,0.25),
  ('CARP-COMM-INT',1,'Drywall board and finishing',200,'m²',30.95,0.3),
  ('CARP-COMM-INT',2,'Acoustic insulation',100,'m²',23.21,0.08);
insert into public.trade_tool_templates (trade, tool_name) values ('carpentry','Mitre saw'),('carpentry','Table saw'),('carpentry','Circular saw'),('carpentry','Framing nailer'),('carpentry','Finish nailer'),('carpentry','Air compressor'),('carpentry','Laser level'),('carpentry','Cordless drill/driver'),('carpentry','Oscillating multitool'),('carpentry','Scaffolding set'),('carpentry','Jigsaw'),('carpentry','Fall-arrest harness kit') on conflict do nothing;
insert into public.trade_safety_templates (trade, document_name) values ('carpentry','Fall protection plan'),('carpentry','Scaffold inspection tag'),('carpentry','Power tool inspection'),('carpentry','Silica exposure control plan'),('carpentry','Tailgate meeting') on conflict do nothing;
insert into public.trade_codes (trade, code_reference) values ('electrical','Canadian Electrical Code, CSA C22.1 (edition adopted by your province)') on conflict (trade) do update set code_reference=excluded.code_reference;
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-200A-UPG','electrical','200A service upgrade','Most common high-ticket residential job; permits, utility coordination and meter base priced in one click',0) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-200A-UPG';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-200A-UPG',0,'200A meter base / main breaker panel, 40 circuit',1,'ea',778.98,6),
  ('ELEC-200A-UPG',1,'Service entrance cable and mast kit',1,'lot',532.99,4),
  ('ELEC-200A-UPG',2,'Grounding and bonding (rods, clamps, #6 Cu)',1,'lot',147.6,2),
  ('ELEC-200A-UPG',3,'Circuit transfers and labelling',24,'ea',6.56,0.35),
  ('ELEC-200A-UPG',4,'Permit and utility disconnect/reconnect coordination',1,'ea',286.99,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-EVSE-48A','electrical','Level 2 EV charger, 48A circuit','Fast-growing demand; load calc and dedicated circuit pre-priced',1) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-EVSE-48A';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-EVSE-48A',0,'Level 2 EVSE hardwired 48A (client or supplied)',1,'ea',892.71,0),
  ('ELEC-EVSE-48A',1,'60A 2-pole breaker',1,'ea',84.31,0.25),
  ('ELEC-EVSE-48A',2,'#6 Cu NMD90 / TECK run',15,'m',13.89,0.25),
  ('ELEC-EVSE-48A',3,'Load calculation, install and commissioning',1,'ea',39.68,3);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-GEN-TS','electrical','Standby generator with transfer switch','High margin; transfer switch, gas coordination and load shed in one package',2) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-GEN-TS';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-GEN-TS',0,'22kW standby generator (pad included)',1,'ea',7453.25,4),
  ('ELEC-GEN-TS',1,'200A automatic transfer switch',1,'ea',1337.76,5),
  ('ELEC-GEN-TS',2,'Feeder and control wiring',20,'m',26.76,0.3),
  ('ELEC-GEN-TS',3,'Concrete/composite pad and setting',1,'ea',238.89,2),
  ('ELEC-GEN-TS',4,'Startup, testing, owner walkthrough',1,'ea',0.0,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-SOLAR-10K','electrical','10 kW rooftop solar PV','Big ticket with rebates; racking, inverter, disconnects pre-built',3) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-SOLAR-10K';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-SOLAR-10K',0,'PV modules 400W',25,'ea',434.45,0.6),
  ('ELEC-SOLAR-10K',1,'String inverter 10kW',1,'ea',4344.48,4),
  ('ELEC-SOLAR-10K',2,'Racking and flashing',25,'ea',116.97,0.4),
  ('ELEC-SOLAR-10K',3,'AC/DC disconnects, combiner, conductors',1,'lot',2005.15,8),
  ('ELEC-SOLAR-10K',4,'Utility interconnection paperwork',1,'ea',0.0,4);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-COMM-TI','electrical','Commercial tenant improvement (per 1,000 sq ft)','Repeatable TI pricing per area unit',4) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-COMM-TI';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-COMM-TI',0,'LED troffers 2x4',12,'ea',467.63,0.9),
  ('ELEC-COMM-TI',1,'Receptacles and data rough-in',16,'ea',112.88,0.7),
  ('ELEC-COMM-TI',2,'EMT conduit and fittings',90,'m',29.03,0.18),
  ('ELEC-COMM-TI',3,'Panel extension / circuits',8,'ea',193.5,0.75),
  ('ELEC-COMM-TI',4,'Exit/emergency lighting',2,'ea',709.51,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-IND-MCC','electrical','Industrial motor circuit with VFD','Industrial niche; VFD, disconnect, TECK and terminations',5) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-IND-MCC';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-IND-MCC',0,'VFD 25HP',1,'ea',6028.72,4),
  ('ELEC-IND-MCC',1,'Fused disconnect 100A',1,'ea',933.02,2),
  ('ELEC-IND-MCC',2,'TECK90 cable 3C #4',40,'m',45.93,0.35),
  ('ELEC-IND-MCC',3,'Glands, cable tray supports',1,'lot',645.93,4),
  ('ELEC-IND-MCC',4,'Megger, rotation check, commissioning',1,'ea',0.0,3);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-LTG-RETRO','electrical','LED lighting retrofit (warehouse, 40 fixtures)','Utility rebate driven; lift and disposal priced in',6) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-LTG-RETRO';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-LTG-RETRO',0,'LED high-bay 150W',40,'ea',361.81,0.75),
  ('ELEC-LTG-RETRO',1,'Lift rental (week)',1,'wk',2094.67,0),
  ('ELEC-LTG-RETRO',2,'Disposal of old fixtures/lamps',40,'ea',11.43,0.1),
  ('ELEC-LTG-RETRO',3,'Controls/occupancy sensors',6,'ea',228.51,0.5);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-RENO-KIT','electrical','Kitchen renovation rewire','Frequent residential job; code-required counter circuits included',7) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-RENO-KIT';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-RENO-KIT',0,'Counter receptacle circuits (split/GFCI)',6,'ea',160.46,1.25),
  ('ELEC-RENO-KIT',1,'Dedicated appliance circuits',4,'ea',192.55,1.5),
  ('ELEC-RENO-KIT',2,'Pot lights',10,'ea',96.27,0.6),
  ('ELEC-RENO-KIT',3,'Under-cabinet lighting and switching',1,'lot',641.83,3);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-HEAT-TRACE','electrical','Heat trace and freeze protection','Prairie/northern niche; long runs priced per metre',8) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-HEAT-TRACE';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-HEAT-TRACE',0,'Self-regulating heat trace',60,'m',41.6,0.25),
  ('ELEC-HEAT-TRACE',1,'Controller with sensor',1,'ea',930.62,3),
  ('ELEC-HEAT-TRACE',2,'Power connection kits and end seals',4,'ea',104.01,0.75),
  ('ELEC-HEAT-TRACE',3,'Insulation tie-in and labelling',60,'m',3.28,0.05);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('ELEC-FIRE-ALARM','electrical','Fire alarm device upgrade (small commercial)','Inspection-driven work; verification included',9) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='ELEC-FIRE-ALARM';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('ELEC-FIRE-ALARM',0,'Addressable smoke/heat detectors',20,'ea',220.43,0.75),
  ('ELEC-FIRE-ALARM',1,'Pull stations and horns/strobes',10,'ea',363.05,1),
  ('ELEC-FIRE-ALARM',2,'Annunciator / panel programming',1,'ea',1555.95,6),
  ('ELEC-FIRE-ALARM',3,'Verification and inspection report',1,'ea',0.0,6);
insert into public.trade_tool_templates (trade, tool_name) values ('electrical','Cordless hammer drill'),('electrical','Impact driver'),('electrical','Fish tape'),('electrical','Conduit bender (EMT 1/2-1")'),('electrical','Hydraulic knockout set'),('electrical','Cable puller'),('electrical','Multimeter CAT III/IV'),('electrical','Insulation tester (megger)'),('electrical','Voltage tester'),('electrical','Band saw (portable)'),('electrical','Lockout/tagout kit'),('electrical','Rotary hammer') on conflict do nothing;
insert into public.trade_safety_templates (trade, document_name) values ('electrical','LOTO permit'),('electrical','Arc flash hazard assessment (CSA Z462)'),('electrical','Energized work permit'),('electrical','Tailgate meeting'),('electrical','Hot work permit') on conflict do nothing;
insert into public.trade_codes (trade, code_reference) values ('general','National Building Code of Canada (edition adopted by your province) and provincial OHS regulations') on conflict (trade) do update set code_reference=excluded.code_reference;
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-BASEMENT','general','Full basement finish (turnkey)','Coordinates framing, electrical, plumbing, HVAC in one price',0) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-BASEMENT';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-BASEMENT',0,'Carpentry and drywall',1,'lot',8206.9,180),
  ('GEN-BASEMENT',1,'Electrical sub allowance',1,'lot',3810.34,0),
  ('GEN-BASEMENT',2,'Plumbing sub allowance (bath)',1,'lot',3224.14,0),
  ('GEN-BASEMENT',3,'HVAC extension',1,'lot',1055.17,0),
  ('GEN-BASEMENT',4,'Flooring and paint',1,'lot',4103.45,60);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-KITCHEN','general','Kitchen renovation (turnkey)','Most requested reno; subs and allowances built in',1) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-KITCHEN';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-KITCHEN',0,'Demolition and disposal',1,'lot',930.91,24),
  ('GEN-KITCHEN',1,'Cabinets and counters allowance',1,'lot',20945.45,0),
  ('GEN-KITCHEN',2,'Electrical and plumbing subs',1,'lot',8727.27,0),
  ('GEN-KITCHEN',3,'Flooring, backsplash, paint',1,'lot',5236.36,40);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-BATH','general','Bathroom renovation (turnkey)','Fast-turn, high-margin',2) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-BATH';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-BATH',0,'Demolition',1,'lot',548.86,12),
  ('GEN-BATH',1,'Plumbing sub',1,'lot',6952.27,0),
  ('GEN-BATH',2,'Tile and waterproofing',1,'lot',4025.0,40),
  ('GEN-BATH',3,'Vanity, fixtures, accessories',1,'lot',4573.86,8);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-ADDITION','general','Home addition (per 25 m²)','Largest residential ticket; design-build',3) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-ADDITION';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-ADDITION',0,'Foundation',1,'lot',22266.67,0),
  ('GEN-ADDITION',1,'Framing shell',1,'lot',28628.57,0),
  ('GEN-ADDITION',2,'MEP subs',1,'lot',25447.62,0),
  ('GEN-ADDITION',3,'Interior finish',1,'lot',23857.14,120);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-TI','general','Commercial tenant improvement (per 100 m²)','Commercial anchor package',4) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-TI';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-TI',0,'Demising walls and ceilings',1,'lot',19885.14,90),
  ('GEN-TI',1,'Electrical/mechanical subs',1,'lot',48608.11,0),
  ('GEN-TI',2,'Flooring and paint',1,'lot',13256.76,40),
  ('GEN-TI',3,'Project management and site supervision',1,'lot',0.0,40);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-GARAGE','general','Detached garage (turnkey 24x24)','Big ticket, repeatable',5) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-GARAGE';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-GARAGE',0,'Slab',1,'lot',6090.29,0),
  ('GEN-GARAGE',1,'Framing and roofing',1,'lot',10827.18,140),
  ('GEN-GARAGE',2,'Electrical sub',1,'lot',2368.45,0),
  ('GEN-GARAGE',3,'Overhead door',1,'ea',1624.08,6);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-SECONDARY','general','Legal secondary suite','Hot niche; fire separation and egress required',6) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-SECONDARY';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-SECONDARY',0,'Fire separation and sound assemblies',1,'lot',15488.57,60),
  ('GEN-SECONDARY',1,'Egress window',1,'ea',6672.0,16),
  ('GEN-SECONDARY',2,'Separate HVAC or dampers',1,'lot',10008.0,0),
  ('GEN-SECONDARY',3,'Kitchen and bath allowance',1,'lot',42891.43,0);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-FLOOD','general','Water damage restoration','Insurance-driven emergency work',7) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-FLOOD';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-FLOOD',0,'Moisture mapping and drying equipment',5,'day',436.32,2),
  ('GEN-FLOOD',1,'Demolition of wet materials',1,'lot',498.65,24),
  ('GEN-FLOOD',2,'Rebuild drywall, insulation, paint',1,'lot',5609.77,60);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-DECK-FENCE','general','Deck and fence package','Outdoor bundle',8) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-DECK-FENCE';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-DECK-FENCE',0,'Deck (pressure treated)',25,'m²',291.74,1.2),
  ('GEN-DECK-FENCE',1,'Fence',30,'m',173.22,0.8);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('GEN-ACCESS','general','Barrier-free accessibility upgrade','Grant-funded niche',9) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='GEN-ACCESS';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('GEN-ACCESS',0,'Ramp',1,'lot',3943.44,40),
  ('GEN-ACCESS',1,'Grab bars and blocking',6,'ea',52.58,1),
  ('GEN-ACCESS',2,'Door widening',2,'ea',394.34,8),
  ('GEN-ACCESS',3,'Curbless shower conversion',1,'lot',6572.4,30);
insert into public.trade_tool_templates (trade, tool_name) values ('general','Laser level'),('general','Generator'),('general','Dust extractor / HEPA vac'),('general','Moisture meter'),('general','Concrete mixer'),('general','Scaffold set'),('general','Ladder set'),('general','Wheelbarrow'),('general','Rotary hammer'),('general','Fall-arrest kit'),('general','First aid kit (site)'),('general','Fire extinguisher') on conflict do nothing;
insert into public.trade_safety_templates (trade, document_name) values ('general','Site-specific safety plan'),('general','Fall protection plan'),('general','Subcontractor safety orientation'),('general','Site inspection'),('general','Tailgate meeting') on conflict do nothing;
insert into public.trade_codes (trade, code_reference) values ('hvac','CSA B52 (refrigeration), CSA B149.1 (gas), CSA F280 (heat loss/gain) and your provincial building code') on conflict (trade) do update set code_reference=excluded.code_reference;
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-FURN-HE','hvac','High-efficiency furnace replacement','Top residential ticket; venting and gas line included',0) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-FURN-HE';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-FURN-HE',0,'96% AFUE furnace 80k BTU',1,'ea',3413.48,6),
  ('HVAC-FURN-HE',1,'PVC venting kit',1,'lot',234.68,2),
  ('HVAC-FURN-HE',2,'Gas line, shutoff and test',1,'lot',149.34,1.5),
  ('HVAC-FURN-HE',3,'Disposal and permit',1,'ea',160.01,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-HP-CC','hvac','Cold-climate heat pump system','Rebate-heavy growth market; sized to F280',1) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-HP-CC';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-HP-CC',0,'Cold-climate ducted heat pump 3 ton',1,'ea',6921.76,10),
  ('HVAC-HP-CC',1,'Line set and refrigerant',1,'lot',488.59,3),
  ('HVAC-HP-CC',2,'Electrical disconnect and whip',1,'ea',122.15,1.5),
  ('HVAC-HP-CC',3,'F280 heat loss calculation',1,'ea',0.0,3),
  ('HVAC-HP-CC',4,'Commissioning and rebate paperwork',1,'ea',0.0,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-MINI-SPLIT','hvac','Ductless mini-split (multi-zone, 3 heads)','Fast install, high margin',2) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-MINI-SPLIT';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-MINI-SPLIT',0,'Multi-zone outdoor unit 24k',1,'ea',4994.0,5),
  ('HVAC-MINI-SPLIT',1,'Wall heads 9k',3,'ea',1047.13,2.5),
  ('HVAC-MINI-SPLIT',2,'Line sets',3,'ea',289.97,1),
  ('HVAC-MINI-SPLIT',3,'Wall pad / stand',1,'ea',322.19,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-AC-REPL','hvac','Central air conditioner replacement','Seasonal bread-and-butter job',3) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-AC-REPL';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-AC-REPL',0,'A/C condenser 2.5 ton',1,'ea',2251.64,5),
  ('HVAC-AC-REPL',1,'Evaporator coil',1,'ea',614.08,2),
  ('HVAC-AC-REPL',2,'Line set flush/replace',1,'lot',204.69,2),
  ('HVAC-AC-REPL',3,'Evacuation, charge, startup',1,'ea',54.59,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-RTU','hvac','Commercial rooftop unit replacement','Big commercial ticket; crane and curb adapter priced in',4) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-RTU';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-RTU',0,'RTU 7.5 ton gas/electric',1,'ea',14633.97,10),
  ('HVAC-RTU',1,'Crane lift',1,'ea',2220.33,0),
  ('HVAC-RTU',2,'Curb adapter',1,'ea',1412.93,4),
  ('HVAC-RTU',3,'Gas and electrical reconnect',1,'lot',302.77,4),
  ('HVAC-RTU',4,'Startup and balancing',1,'ea',0.0,4);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-HRV-ERV','hvac','HRV / ERV installation','Code-driven on new builds; ducting included',5) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-HRV-ERV';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-HRV-ERV',0,'HRV/ERV unit',1,'ea',938.46,6),
  ('HVAC-HRV-ERV',1,'Insulated duct and hoods',1,'lot',222.27,4),
  ('HVAC-HRV-ERV',2,'Balancing and controls',1,'ea',59.27,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-BOILER','hvac','Hydronic boiler replacement','High-ticket specialty; near-boiler piping included',6) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-BOILER';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-BOILER',0,'Condensing combi boiler',1,'ea',4027.15,10),
  ('HVAC-BOILER',1,'Near-boiler piping, pumps, valves',1,'lot',1006.79,8),
  ('HVAC-BOILER',2,'Venting',1,'lot',232.34,2),
  ('HVAC-BOILER',3,'Fill, purge, commissioning',1,'ea',38.72,3);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-DUCT-NEW','hvac','New construction ductwork (per 2,000 sq ft)','Repeatable per-house package',7) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-DUCT-NEW';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-DUCT-NEW',0,'Supply and return trunk/branches',1,'lot',3359.16,40),
  ('HVAC-DUCT-NEW',1,'Registers and grilles',18,'ea',26.24,0.3),
  ('HVAC-DUCT-NEW',2,'Duct sealing and testing',1,'ea',157.46,4);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-PM-PLAN','hvac','Annual maintenance agreement (10 sites)','Recurring revenue builder',8) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-PM-PLAN';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-PM-PLAN',0,'Spring/fall inspections',20,'visit',1.31,0.057),
  ('HVAC-PM-PLAN',1,'Filters',40,'ea',0.94,0.004),
  ('HVAC-PM-PLAN',2,'Service report and deficiency list',20,'ea',0.0,0.009);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('HVAC-REFRIG-WI','hvac','Walk-in cooler refrigeration system','Commercial refrigeration niche; ODS licence required',9) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='HVAC-REFRIG-WI';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('HVAC-REFRIG-WI',0,'Condensing unit and evaporator',1,'ea',8866.15,12),
  ('HVAC-REFRIG-WI',1,'Line sets, drain, heater',1,'lot',912.69,6),
  ('HVAC-REFRIG-WI',2,'Controls and startup',1,'ea',391.15,4);
insert into public.trade_tool_templates (trade, tool_name) values ('hvac','Refrigerant recovery machine'),('hvac','Vacuum pump'),('hvac','Digital manifold gauges'),('hvac','Micron gauge'),('hvac','Nitrogen regulator'),('hvac','Combustion analyzer'),('hvac','Torch kit'),('hvac','Flaring/swaging tool'),('hvac','Leak detector'),('hvac','Sheet metal brake'),('hvac','Gas leak detector'),('hvac','Ladder 8 ft') on conflict do nothing;
insert into public.trade_safety_templates (trade, document_name) values ('hvac','Refrigerant handling record (ODS)'),('hvac','Gas appliance commissioning record'),('hvac','Hot work permit'),('hvac','Confined space entry permit'),('hvac','Tailgate meeting') on conflict do nothing;
insert into public.trade_codes (trade, code_reference) values ('plumbing','National Plumbing Code of Canada (edition adopted by your province) and CSA B149.1 for gas') on conflict (trade) do update set code_reference=excluded.code_reference;
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-WH-TANKLESS','plumbing','Tankless water heater conversion','Top upsell; gas upsizing and venting included',0) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-WH-TANKLESS';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-WH-TANKLESS',0,'Condensing tankless 199k BTU',1,'ea',2323.67,6),
  ('PLMB-WH-TANKLESS',1,'Gas line upsize',1,'lot',280.44,3),
  ('PLMB-WH-TANKLESS',2,'Venting kit',1,'lot',200.32,1.5),
  ('PLMB-WH-TANKLESS',3,'Remove and dispose old tank',1,'ea',48.08,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-REPIPE','plumbing','Whole-home repipe (PEX)','Large ticket; access and patch noted',1) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-REPIPE';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-REPIPE',0,'PEX-A pipe and fittings',1,'lot',4555.69,32),
  ('PLMB-REPIPE',1,'Manifold and shutoffs',1,'ea',931.85,4),
  ('PLMB-REPIPE',2,'Pressure test',1,'ea',0.0,2),
  ('PLMB-REPIPE',3,'Drywall access/patch allowance',1,'lot',1242.46,0);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-SEWER','plumbing','Sewer line replacement (per 15 m)','Emergency high-ticket; camera and excavation included',2) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-SEWER';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-SEWER',0,'Camera inspection',1,'ea',0.0,2),
  ('PLMB-SEWER',1,'Excavation and backfill',15,'m',328.04,1),
  ('PLMB-SEWER',2,'PVC sewer pipe and fittings',15,'m',191.36,0.4),
  ('PLMB-SEWER',3,'Cleanout installation',1,'ea',984.11,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-BATH-RI','plumbing','Bathroom rough-in and finish','Common reno package',3) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-BATH-RI';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-BATH-RI',0,'Toilet, vanity, tub/shower rough-in',1,'lot',2572.66,12),
  ('PLMB-BATH-RI',1,'Fixtures set and trim',1,'lot',1187.38,6),
  ('PLMB-BATH-RI',2,'Venting',1,'lot',474.95,3);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-BWV','plumbing','Backwater valve installation','Flood-rebate niche',4) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-BWV';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-BWV',0,'Backwater valve',1,'ea',558.25,4),
  ('PLMB-BWV',1,'Concrete cut and repair',1,'lot',304.5,4),
  ('PLMB-BWV',2,'Permit and inspection',1,'ea',152.25,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-SUMP','plumbing','Sump pump system with battery backup','Seasonal high-demand',5) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-SUMP';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-SUMP',0,'Sump pit and pump',1,'ea',687.14,4),
  ('PLMB-SUMP',1,'Battery backup pump',1,'ea',634.29,2),
  ('PLMB-SUMP',2,'Discharge line and check valve',1,'lot',158.57,2);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-SOFTENER','plumbing','Water softener and filtration','Good-margin add-on',6) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-SOFTENER';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-SOFTENER',0,'Water softener',1,'ea',1472.07,3),
  ('PLMB-SOFTENER',1,'Carbon/sediment filter',1,'ea',460.02,1.5),
  ('PLMB-SOFTENER',2,'Bypass and drain',1,'lot',110.41,1);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-BFP','plumbing','Backflow preventer install and test','Commercial compliance niche',7) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-BFP';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-BFP',0,'RP backflow assembly 2"',1,'ea',2777.5,5),
  ('PLMB-BFP',1,'Annual test and tag',1,'ea',0.0,1.5);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-COMM-WR','plumbing','Commercial washroom fit-out','Commercial ticket; barrier-free fixtures',8) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-COMM-WR';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-COMM-WR',0,'Toilets/urinals/lavs (barrier-free)',6,'ea',2489.86,4),
  ('PLMB-COMM-WR',1,'Copper/PEX supply',1,'lot',5745.83,20),
  ('PLMB-COMM-WR',2,'DWV and venting',1,'lot',6895.0,24);
insert into public.trade_packages (code, trade, name, why_it_sells, sort) values ('PLMB-GAS-APPL','plumbing','Gas line for appliances (BBQ/range/dryer)','Quick add-on, small but frequent',9) on conflict (code) do update set name=excluded.name, why_it_sells=excluded.why_it_sells, sort=excluded.sort;
delete from public.trade_package_lines where package_code='PLMB-GAS-APPL';
insert into public.trade_package_lines (package_code, sort, description, quantity, unit, material_unit_cost, labour_hours_per_unit) values
  ('PLMB-GAS-APPL',0,'Gas pipe and fittings',10,'m',17.6,0.498),
  ('PLMB-GAS-APPL',1,'Shutoffs and connectors',2,'ea',56.0,0.415),
  ('PLMB-GAS-APPL',2,'Pressure test',1,'ea',0.0,0.831);
insert into public.trade_tool_templates (trade, tool_name) values ('plumbing','PEX expansion tool'),('plumbing','Press tool (copper/ProPress)'),('plumbing','Pipe threader'),('plumbing','Drain snake / auger'),('plumbing','Sewer camera'),('plumbing','Hydro jetter'),('plumbing','Torch kit'),('plumbing','Reciprocating saw'),('plumbing','Pipe cutters'),('plumbing','Test pump'),('plumbing','Core drill'),('plumbing','Gas leak detector') on conflict do nothing;
insert into public.trade_safety_templates (trade, document_name) values ('plumbing','Excavation / trench safety checklist'),('plumbing','Confined space entry permit'),('plumbing','Hot work permit'),('plumbing','Gas line test record'),('plumbing','Tailgate meeting') on conflict do nothing;

-- (replaced further down by the province-aware version)
create or replace function public.add_trade_package(p_estimate_id bigint, p_package_code text)
returns int language plpgsql security invoker set search_path = '' as $$
declare v_company uuid := public.current_company_id(); v_start int; v_n int;
begin
  if not exists (select 1 from public.estimates e where e.id = p_estimate_id and e.company_id = v_company) then
    raise exception 'Estimate not found';
  end if;
  select coalesce(max(sort), -1) + 1 into v_start from public.estimate_items where estimate_id = p_estimate_id;
  insert into public.estimate_items (estimate_id, company_id, description, quantity, unit, material_unit_cost, labour_hours_per_unit, sort, data)
  select p_estimate_id, v_company,
         coalesce(o.description, l.description), l.quantity, l.unit,
         coalesce(o.material_unit_cost, l.material_unit_cost),
         coalesce(o.labour_hours_per_unit, l.labour_hours_per_unit),
         v_start + l.sort,
         jsonb_build_object('package_code', p_package_code, 'package_line_id', l.id)
  from public.trade_package_lines l
  left join public.company_package_overrides o on o.line_id = l.id and o.company_id = v_company
  where l.package_code = p_package_code
  order by l.sort;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Unknown package %', p_package_code; end if;
  return v_n;
end $$;
revoke all on function public.add_trade_package(bigint, text) from public, anon;
grant execute on function public.add_trade_package(bigint, text) to authenticated;

-- Tax for a province: returns the parts and the combined rate
create or replace function public.province_tax(p_province text)
returns table (gst_pct numeric, pst_pct numeric, hst_pct numeric, combined_pct numeric, tax_label text)
language sql stable set search_path = '' as $$
  select gst_pct, pst_pct, hst_pct, gst_pct + pst_pct + hst_pct, tax_label
  from public.provincial_tax_rates where province_code = upper(p_province)
$$;
grant execute on function public.province_tax(text) to authenticated;

-- Copy a trade's starter tools into the company tool crib is left to the app (tool_crib columns vary);
-- read them with: select tool_name from public.trade_tool_templates where trade = 'electrical';

-- =====================================================================
-- PRICING: researched benchmarks, regional factors, buffers, history,
-- and the twice-monthly AI review queue.
-- Package lines above are COST (before markup), calibrated so that
-- cost x 1.25 markup at a $65/h burdened labour cost = the researched
-- typical installed price (Western Canada, before tax, 2025-2026 sources).
-- The 1.25 markup and $65/h are assumptions; each company sets its own.
-- =====================================================================

create table if not exists public.price_benchmarks (
  package_code text not null references public.trade_packages(code) on delete cascade,
  province_code text not null default 'WEST',   -- WEST = Western Canada range
  low numeric, typical numeric, high numeric,
  basis text not null check (basis in ('sourced','derived','ai_update')),
  sources text[] not null default '{}',
  checked_at date not null default current_date,
  primary key (package_code, province_code)
);

create table if not exists public.regional_factors (
  province_code text primary key,
  factor numeric not null,          -- multiplier on package material cost vs Alberta baseline
  basis text not null,
  note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.price_buffers (
  kind text primary key check (kind in ('materials','labour','remote')),
  pct numeric not null,
  basis text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_benchmarks (
  trade text not null, province_code text not null,
  median_wage numeric, high_wage numeric,
  source text, checked_at date not null default current_date,
  primary key (trade, province_code)
);

create table if not exists public.payroll_burden (
  province_code text not null, item text not null, pct numeric not null,
  source text, effective_year int not null,
  primary key (province_code, item, effective_year)
);

create table if not exists public.price_history (
  id bigint generated always as identity primary key,
  table_name text not null, row_key text not null,
  old_value jsonb, new_value jsonb,
  changed_by text not null default 'system',
  changed_at timestamptz not null default now()
);

-- AI proposals land here. Small moves auto-apply; big moves wait for the owner.
create table if not exists public.price_update_queue (
  id bigint generated always as identity primary key,
  package_code text not null references public.trade_packages(code) on delete cascade,
  province_code text not null default 'WEST',
  proposed_low numeric, proposed_typical numeric not null, proposed_high numeric,
  sources text[] not null,
  ai_model text, ai_notes text,
  change_pct numeric,
  status text not null default 'pending' check (status in ('pending','applied','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.price_refresh_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  proposals int default 0, auto_applied int default 0, queued int default 0,
  error text
);

do $$
declare t text;
begin
  foreach t in array array['price_benchmarks','regional_factors','price_buffers','labour_benchmarks','payroll_burden']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t||'_read', t);
  end loop;
  -- history, queue and runs: service role only (no policies = no user access)
  foreach t in array array['price_history','price_update_queue','price_refresh_runs']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

alter table public.companies add column if not exists labour_cost_rate numeric not null default 65;
alter table public.companies add column if not exists remote_site boolean not null default false;

insert into public.price_benchmarks (package_code, province_code, low, typical, high, basis, sources, checked_at) values
('ELEC-200A-UPG','WEST',2500,4200,10000,'sourced',array['https://renoclair.ca/en/200-amp-panel-upgrade-cost/','https://voltaelectric.ca/blog/electrical-panel-upgrade-estimate/']::text[],'2026-12-07'),
('ELEC-200A-UPG','BC',null,3900,null,'sourced',array['https://renoclair.ca/en/200-amp-panel-upgrade-cost/','https://voltaelectric.ca/blog/electrical-panel-upgrade-estimate/']::text[],'2026-12-07'),
('ELEC-200A-UPG','AB',null,3600,null,'sourced',array['https://renoclair.ca/en/200-amp-panel-upgrade-cost/','https://voltaelectric.ca/blog/electrical-panel-upgrade-estimate/']::text[],'2026-12-07'),
('ELEC-EVSE-48A','WEST',1450,2100,3900,'sourced',array['https://renoclair.ca/en/level-2-ev-charger-installation-cost/','https://chargenews.ca/blog/home-ev-charger-installation-cost-canada/']::text[],'2026-12-07'),
('ELEC-EVSE-48A','BC',null,2150,null,'sourced',array['https://renoclair.ca/en/level-2-ev-charger-installation-cost/','https://chargenews.ca/blog/home-ev-charger-installation-cost-canada/']::text[],'2026-12-07'),
('ELEC-EVSE-48A','AB',null,2000,null,'sourced',array['https://renoclair.ca/en/level-2-ev-charger-installation-cost/','https://chargenews.ca/blog/home-ev-charger-installation-cost-canada/']::text[],'2026-12-07'),
('ELEC-GEN-TS','WEST',11000,13500,18000,'sourced',array['https://volts.ca/blogs/educational/standby-generator-cost-in-canada','https://thewattguide.com/articles/generac-generator-cost/']::text[],'2026-12-07'),
('ELEC-GEN-TS','BC',null,14500,null,'sourced',array['https://volts.ca/blogs/educational/standby-generator-cost-in-canada','https://thewattguide.com/articles/generac-generator-cost/']::text[],'2026-12-07'),
('ELEC-GEN-TS','AB',null,13500,null,'sourced',array['https://volts.ca/blogs/educational/standby-generator-cost-in-canada','https://thewattguide.com/articles/generac-generator-cost/']::text[],'2026-12-07'),
('ELEC-GEN-TS','SK',null,13000,null,'sourced',array['https://volts.ca/blogs/educational/standby-generator-cost-in-canada','https://thewattguide.com/articles/generac-generator-cost/']::text[],'2026-12-07'),
('ELEC-GEN-TS','MB',null,13000,null,'sourced',array['https://volts.ca/blogs/educational/standby-generator-cost-in-canada','https://thewattguide.com/articles/generac-generator-cost/']::text[],'2026-12-07'),
('ELEC-SOLAR-10K','WEST',24000,28500,35000,'sourced',array['https://www.gridforcesystems.com/blog/solar-installation-costs-2025','https://www.solisenergy.ca/blog/solar-cost-alberta-2025']::text[],'2026-12-07'),
('ELEC-SOLAR-10K','BC',null,31500,null,'sourced',array['https://www.gridforcesystems.com/blog/solar-installation-costs-2025','https://www.solisenergy.ca/blog/solar-cost-alberta-2025']::text[],'2026-12-07'),
('ELEC-SOLAR-10K','AB',null,27500,null,'sourced',array['https://www.gridforcesystems.com/blog/solar-installation-costs-2025','https://www.solisenergy.ca/blog/solar-cost-alberta-2025']::text[],'2026-12-07'),
('ELEC-SOLAR-10K','SK',null,29500,null,'sourced',array['https://www.gridforcesystems.com/blog/solar-installation-costs-2025','https://www.solisenergy.ca/blog/solar-cost-alberta-2025']::text[],'2026-12-07'),
('ELEC-SOLAR-10K','MB',null,29500,null,'sourced',array['https://www.gridforcesystems.com/blog/solar-installation-costs-2025','https://www.solisenergy.ca/blog/solar-cost-alberta-2025']::text[],'2026-12-07'),
('ELEC-COMM-TI','WEST',12000,20000,35000,'derived','{}'::text[],'2026-12-07'),
('ELEC-IND-MCC','WEST',9000,14000,22000,'derived','{}'::text[],'2026-12-07'),
('ELEC-LTG-RETRO','WEST',16000,26000,40000,'derived',array['https://lgdelectric.com/commercial-led-retrofit-vancouver/','https://votatec.ca/blog/led-retrofit-guide-commercial-lighting/']::text[],'2026-12-07'),
('ELEC-RENO-KIT','WEST',3500,6000,10000,'derived','{}'::text[],'2026-12-07'),
('ELEC-HEAT-TRACE','WEST',4000,7000,12000,'derived','{}'::text[],'2026-12-07'),
('ELEC-FIRE-ALARM','WEST',9000,15000,25000,'derived','{}'::text[],'2026-12-07'),
('HVAC-FURN-HE','WEST',4000,5800,8500,'sourced',array['https://servicedispatch.ca/furnace-installation-cost-winnipeg','https://realcostiq.com/ca/furnace-replacement-cost-calculator/']::text[],'2026-12-07'),
('HVAC-FURN-HE','BC',null,6500,null,'sourced',array['https://servicedispatch.ca/furnace-installation-cost-winnipeg','https://realcostiq.com/ca/furnace-replacement-cost-calculator/']::text[],'2026-12-07'),
('HVAC-FURN-HE','AB',null,5500,null,'sourced',array['https://servicedispatch.ca/furnace-installation-cost-winnipeg','https://realcostiq.com/ca/furnace-replacement-cost-calculator/']::text[],'2026-12-07'),
('HVAC-FURN-HE','SK',null,4850,null,'sourced',array['https://servicedispatch.ca/furnace-installation-cost-winnipeg','https://realcostiq.com/ca/furnace-replacement-cost-calculator/']::text[],'2026-12-07'),
('HVAC-FURN-HE','MB',null,6000,null,'sourced',array['https://servicedispatch.ca/furnace-installation-cost-winnipeg','https://realcostiq.com/ca/furnace-replacement-cost-calculator/']::text[],'2026-12-07'),
('HVAC-HP-CC','WEST',8200,11000,16000,'sourced',array['https://renoclair.ca/en/heat-pump-cost-calculator/','https://romaheating.ca/how-much-does-heat-pump-installation-cost-bc/']::text[],'2026-12-07'),
('HVAC-HP-CC','BC',null,10800,null,'sourced',array['https://renoclair.ca/en/heat-pump-cost-calculator/','https://romaheating.ca/how-much-does-heat-pump-installation-cost-bc/']::text[],'2026-12-07'),
('HVAC-HP-CC','AB',null,10900,null,'sourced',array['https://renoclair.ca/en/heat-pump-cost-calculator/','https://romaheating.ca/how-much-does-heat-pump-installation-cost-bc/']::text[],'2026-12-07'),
('HVAC-MINI-SPLIT','WEST',8500,13000,18500,'sourced',array['https://renoclair.ca/en/heat-pump-cost-calculator/','https://plumbingcosts.ca/heat-pump-installation/bc/']::text[],'2026-12-07'),
('HVAC-MINI-SPLIT','BC',null,13800,null,'sourced',array['https://renoclair.ca/en/heat-pump-cost-calculator/','https://plumbingcosts.ca/heat-pump-installation/bc/']::text[],'2026-12-07'),
('HVAC-AC-REPL','WEST',3000,4800,7500,'sourced',array['https://calgarytradehq.ca/guides/cost-of-hvac-calgary','https://www.bark.com/en/ca/central-air-conditioning-installation/air-conditioning-installation-costs/']::text[],'2026-12-07'),
('HVAC-AC-REPL','AB',null,4400,null,'sourced',array['https://calgarytradehq.ca/guides/cost-of-hvac-calgary','https://www.bark.com/en/ca/central-air-conditioning-installation/air-conditioning-installation-costs/']::text[],'2026-12-07'),
('HVAC-AC-REPL','MB',null,4300,null,'sourced',array['https://calgarytradehq.ca/guides/cost-of-hvac-calgary','https://www.bark.com/en/ca/central-air-conditioning-installation/air-conditioning-installation-costs/']::text[],'2026-12-07'),
('HVAC-RTU','WEST',17000,25000,40000,'derived',array['https://www.ecofrostheating.ca/blog/commercial-hvac-cost-toronto']::text[],'2026-12-07'),
('HVAC-HRV-ERV','WEST',1500,2500,3500,'sourced',array['https://romaheating.ca/hrv-installation-cost/']::text[],'2026-12-07'),
('HVAC-HRV-ERV','BC',null,2500,null,'sourced',array['https://romaheating.ca/hrv-installation-cost/']::text[],'2026-12-07'),
('HVAC-BOILER','WEST',5050,8500,16000,'sourced',array['https://plumbingcosts.ca/boiler-replacement/bc/vancouver/','https://romaheating.ca/combi-boiler-replacement-cost-vancouver/']::text[],'2026-12-07'),
('HVAC-BOILER','BC',null,8050,null,'sourced',array['https://plumbingcosts.ca/boiler-replacement/bc/vancouver/','https://romaheating.ca/combi-boiler-replacement-cost-vancouver/']::text[],'2026-12-07'),
('HVAC-DUCT-NEW','WEST',6000,9000,14000,'derived',array['https://realcostiq.com/ca/furnace-replacement-cost-calculator/']::text[],'2026-12-07'),
('HVAC-PM-PLAN','WEST',100,200,345,'sourced',array['https://calgarytradehq.ca/guides/cost-of-hvac-calgary','https://www.ecofrostheating.ca/blog/commercial-hvac-cost-toronto']::text[],'2026-12-07'),
('HVAC-PM-PLAN','AB',null,150,null,'sourced',array['https://calgarytradehq.ca/guides/cost-of-hvac-calgary','https://www.ecofrostheating.ca/blog/commercial-hvac-cost-toronto']::text[],'2026-12-07'),
('HVAC-REFRIG-WI','WEST',10800,14500,18400,'derived',array['https://commgearpro.com/food-service-equipment/how-much-do-commercial-walk-in-cooler-refrigeration-systems-cost']::text[],'2026-12-07'),
('PLMB-WH-TANKLESS','WEST',2200,4500,8500,'sourced',array['https://calgaryplumbingpro.com/costs/tankless-water-heater/','https://bprmechanical.ca/blog/tankless-water-heater-replacement-cost-calgary']::text[],'2026-12-07'),
('PLMB-WH-TANKLESS','AB',null,4500,null,'sourced',array['https://calgaryplumbingpro.com/costs/tankless-water-heater/','https://bprmechanical.ca/blog/tankless-water-heater-replacement-cost-calgary']::text[],'2026-12-07'),
('PLMB-REPIPE','WEST',8000,11500,15000,'sourced',array['https://calgaryplumbingpro.com/costs/','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('PLMB-REPIPE','AB',null,11500,null,'sourced',array['https://calgaryplumbingpro.com/costs/','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('PLMB-SEWER','WEST',7000,13000,25000,'derived',array['https://calgaryplumbingpro.com/costs/','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('PLMB-BATH-RI','WEST',4000,7000,12000,'derived',array['https://calgaryplumbingpro.com/costs/']::text[],'2026-12-07'),
('PLMB-BATH-RI','AB',null,7000,null,'derived',array['https://calgaryplumbingpro.com/costs/']::text[],'2026-12-07'),
('PLMB-BWV','WEST',1750,2000,5000,'sourced',array['https://evcomech.com/how-much-does-a-backwater-valve-cost-in-edmonton-your-2025-guide/']::text[],'2026-12-07'),
('PLMB-BWV','AB',null,1750,null,'sourced',array['https://evcomech.com/how-much-does-a-backwater-valve-cost-in-edmonton-your-2025-guide/']::text[],'2026-12-07'),
('PLMB-SUMP','WEST',1500,2500,4000,'derived',array['https://calgaryplumbingpro.com/costs/']::text[],'2026-12-07'),
('PLMB-SUMP','AB',null,2500,null,'derived',array['https://calgaryplumbingpro.com/costs/']::text[],'2026-12-07'),
('PLMB-SOFTENER','WEST',1500,3000,6000,'derived',array['https://rangerprosheatingcooling.com/tankless-water-heater-installation/']::text[],'2026-12-07'),
('PLMB-SOFTENER','AB',null,3000,null,'derived',array['https://rangerprosheatingcooling.com/tankless-water-heater-installation/']::text[],'2026-12-07'),
('PLMB-BFP','WEST',2500,4000,7000,'derived',array['https://tradesmanplaybook.com/calculators/backflow-preventer-install/','https://www.readyhomecanada.com/water-damage/backflow-preventer-canada/']::text[],'2026-12-07'),
('PLMB-COMM-WR','WEST',25000,40000,65000,'derived',array['https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('PLMB-GAS-APPL','WEST',400,900,2000,'sourced',array['https://calgaryplumbingpro.com/costs/tankless-water-heater/']::text[],'2026-12-07'),
('PLMB-GAS-APPL','AB',null,900,null,'sourced',array['https://calgaryplumbingpro.com/costs/tankless-water-heater/']::text[],'2026-12-07'),
('CARP-DECK','WEST',10000,15000,22000,'sourced',array['https://www.fiberwood.ca/composite-decking-price/','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('CARP-DECK','BC',null,17000,null,'sourced',array['https://www.fiberwood.ca/composite-decking-price/','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('CARP-DECK','AB',null,15000,null,'sourced',array['https://www.fiberwood.ca/composite-decking-price/','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('CARP-BASEMENT','WEST',9000,13000,20000,'derived',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-BASEMENT','BC',null,15000,null,'derived',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-BASEMENT','AB',null,13000,null,'derived',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-BASEMENT','SK',null,11000,null,'derived',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-BASEMENT','MB',null,11000,null,'derived',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-ADDITION','WEST',27000,40000,60000,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-per-square-foot-vancouver-2025/']::text[],'2026-12-07'),
('CARP-KITCHEN','WEST',1800,2700,4500,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-breakdown-by-trade-vancouver/']::text[],'2026-12-07'),
('CARP-KITCHEN','BC',null,3200,null,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-breakdown-by-trade-vancouver/']::text[],'2026-12-07'),
('CARP-KITCHEN','AB',null,2700,null,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-breakdown-by-trade-vancouver/']::text[],'2026-12-07'),
('CARP-ROOF','WEST',10000,12500,16500,'sourced',array['https://hksconstruction.ca/calgary-roofing/cost/','https://www.raicoroofing.ca/blog/roof-replacement-cost-calgary']::text[],'2026-12-07'),
('CARP-ROOF','AB',null,12500,null,'sourced',array['https://hksconstruction.ca/calgary-roofing/cost/','https://www.raicoroofing.ca/blog/roof-replacement-cost-calgary']::text[],'2026-12-07'),
('CARP-WINDOWS','WEST',6000,10000,15000,'sourced',array['https://calgarytradehq.ca/guides/cost-of-windows-doors-calgary','https://servicedispatch.ca/window-replacement-cost-calgary']::text[],'2026-12-07'),
('CARP-WINDOWS','BC',null,13000,null,'sourced',array['https://calgarytradehq.ca/guides/cost-of-windows-doors-calgary','https://servicedispatch.ca/window-replacement-cost-calgary']::text[],'2026-12-07'),
('CARP-WINDOWS','AB',null,10000,null,'sourced',array['https://calgarytradehq.ca/guides/cost-of-windows-doors-calgary','https://servicedispatch.ca/window-replacement-cost-calgary']::text[],'2026-12-07'),
('CARP-STAIRS','WEST',6000,12000,30000,'derived',array['https://rockypointprojects.com/renovation-cost-guide']::text[],'2026-12-07'),
('CARP-GARAGE','WEST',9000,13000,18000,'derived',array['https://altahome.ca/calgary-garage-builders/']::text[],'2026-12-07'),
('CARP-GARAGE','AB',null,13000,null,'derived',array['https://altahome.ca/calgary-garage-builders/']::text[],'2026-12-07'),
('CARP-SIDING','WEST',10000,16000,29000,'sourced',array['https://stateracontracting.com/blog/siding-replacement-cost-calgary','https://bhumicalculator.com/countries/canada/board-and-batten-siding-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-SIDING','BC',null,17500,null,'sourced',array['https://stateracontracting.com/blog/siding-replacement-cost-calgary','https://bhumicalculator.com/countries/canada/board-and-batten-siding-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-SIDING','AB',null,16000,null,'sourced',array['https://stateracontracting.com/blog/siding-replacement-cost-calgary','https://bhumicalculator.com/countries/canada/board-and-batten-siding-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-SIDING','SK',null,15000,null,'sourced',array['https://stateracontracting.com/blog/siding-replacement-cost-calgary','https://bhumicalculator.com/countries/canada/board-and-batten-siding-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-SIDING','MB',null,15000,null,'sourced',array['https://stateracontracting.com/blog/siding-replacement-cost-calgary','https://bhumicalculator.com/countries/canada/board-and-batten-siding-cost-per-square-foot']::text[],'2026-12-07'),
('CARP-COMM-INT','WEST',16000,24000,35000,'derived',array['https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('CARP-COMM-INT','BC',null,30000,null,'derived',array['https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('CARP-COMM-INT','AB',null,24000,null,'derived',array['https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('GEN-BASEMENT','WEST',30000,45000,70000,'sourced',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-BASEMENT','BC',null,52000,null,'sourced',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-BASEMENT','AB',null,45000,null,'sourced',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-BASEMENT','SK',null,35000,null,'sourced',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-BASEMENT','MB',null,35000,null,'sourced',array['https://bhumicalculator.com/countries/canada/basement-development-calgary-cost-per-square-foot','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-KITCHEN','WEST',30000,50000,80000,'sourced',array['https://meinhaus.ca/articles/the-ultimate-home-renovation-cost-guide-in-canada-2025-edition','https://rockypointprojects.com/renovation-cost-guide']::text[],'2026-12-07'),
('GEN-KITCHEN','BC',null,60000,null,'sourced',array['https://meinhaus.ca/articles/the-ultimate-home-renovation-cost-guide-in-canada-2025-edition','https://rockypointprojects.com/renovation-cost-guide']::text[],'2026-12-07'),
('GEN-KITCHEN','AB',null,45000,null,'sourced',array['https://meinhaus.ca/articles/the-ultimate-home-renovation-cost-guide-in-canada-2025-edition','https://rockypointprojects.com/renovation-cost-guide']::text[],'2026-12-07'),
('GEN-BATH','WEST',15000,25000,45000,'sourced',array['https://meinhaus.ca/articles/the-ultimate-home-renovation-cost-guide-in-canada-2025-edition','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-BATH','BC',null,32000,null,'sourced',array['https://meinhaus.ca/articles/the-ultimate-home-renovation-cost-guide-in-canada-2025-edition','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-BATH','AB',null,25000,null,'sourced',array['https://meinhaus.ca/articles/the-ultimate-home-renovation-cost-guide-in-canada-2025-edition','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-ADDITION','WEST',95000,135000,190000,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-per-square-foot-vancouver-2025/']::text[],'2026-12-07'),
('GEN-ADDITION','BC',null,160000,null,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-per-square-foot-vancouver-2025/']::text[],'2026-12-07'),
('GEN-ADDITION','AB',null,120000,null,'derived',array['https://vancouvergeneralcontractors.com/renovation-cost-per-square-foot-vancouver-2025/']::text[],'2026-12-07'),
('GEN-TI','WEST',86000,116000,188000,'sourced',array['https://www.hkcconstruction.com/blogs/commercial-tenant-improvement-costs-per-square-foot-benchmarks','https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('GEN-TI','BC',null,143000,null,'sourced',array['https://www.hkcconstruction.com/blogs/commercial-tenant-improvement-costs-per-square-foot-benchmarks','https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('GEN-TI','AB',null,116000,null,'sourced',array['https://www.hkcconstruction.com/blogs/commercial-tenant-improvement-costs-per-square-foot-benchmarks','https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('GEN-TI','MB',null,110000,null,'sourced',array['https://www.hkcconstruction.com/blogs/commercial-tenant-improvement-costs-per-square-foot-benchmarks','https://www.buildlor.org/cost/vancouver-bc/retail-fitout']::text[],'2026-12-07'),
('GEN-GARAGE','WEST',30000,38000,50000,'sourced',array['https://altahome.ca/calgary-garage-builders/','https://www.rmprocalgary.ca/garage-construction']::text[],'2026-12-07'),
('GEN-GARAGE','AB',null,38000,null,'sourced',array['https://altahome.ca/calgary-garage-builders/','https://www.rmprocalgary.ca/garage-construction']::text[],'2026-12-07'),
('GEN-SECONDARY','WEST',70000,100000,140000,'sourced',array['https://industryoversight.ca/guides/cost-to-finish-a-basement-canada/','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-SECONDARY','BC',null,80000,null,'sourced',array['https://industryoversight.ca/guides/cost-to-finish-a-basement-canada/','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-SECONDARY','AB',null,100000,null,'sourced',array['https://industryoversight.ca/guides/cost-to-finish-a-basement-canada/','https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-FLOOD','WEST',5000,18000,45000,'sourced',array['https://rates.ca/resources/what-is-cost-of-repairing-flooded-basement']::text[],'2026-12-07'),
('GEN-DECK-FENCE','WEST',14000,20000,28000,'derived',array['https://bremo.io/canada-deck-addition-costs','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-DECK-FENCE','AB',null,20000,null,'derived',array['https://bremo.io/canada-deck-addition-costs','https://altahome.ca/pricing/']::text[],'2026-12-07'),
('GEN-ACCESS','WEST',12000,22000,40000,'derived',array['https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07'),
('GEN-ACCESS','BC',null,25000,null,'derived',array['https://walkergeneralcontractors.ca/how-to-budget-for-your-vancouver-home-renovation/']::text[],'2026-12-07')
on conflict (package_code, province_code) do update set low=excluded.low, typical=excluded.typical, high=excluded.high, basis=excluded.basis, sources=excluded.sources, checked_at=excluded.checked_at;
insert into public.regional_factors (province_code, factor, basis, note) values
('AB',1.0,'derived','Baseline. Most researched prices are Calgary/Edmonton.'),
('BC',1.12,'derived','Researched BC prices ran about 10-15% above Alberta (e.g. decks, windows, basements, kitchens).'),
('SK',0.95,'derived','Prairie sources ran 0-20% below Alberta; StatCan Q3 2026 shows Regina/Saskatoon costs rising fastest (+5-7%), so kept close to AB.'),
('MB',0.95,'derived','Winnipeg sources ran 0-20% below Alberta (basements, TI, AC).'),
('ON',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('QC',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('NS',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('NB',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('NL',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('PE',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('YT',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('NT',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.'),
('NU',1.0,'not_researched','Placeholder until this province is researched. Set remote_site for northern jobs.')
on conflict (province_code) do nothing;
insert into public.price_buffers (kind, pct, basis) values
('materials',7,'Estimate: StatCan Q3 2026 non-residential costs up 4-6% a year on the Prairies, plus tariff risk on steel and metal'),
('labour',5,'Estimate: rising wages and skilled-labour shortages (StatCan)'),
('remote',15,'Estimate: freight and camp costs for northern/remote sites')
on conflict (kind) do nothing;
insert into public.labour_benchmarks (trade, province_code, median_wage, high_wage, source, checked_at) values
('electrical','AB',39.2,48.0,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07'),
('electrical','BC',36.0,50.0,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07'),
('electrical','SK',38.0,49.35,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07'),
('electrical','MB',36.0,45.0,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07'),
('electrical','ON',35.0,53.0,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07'),
('electrical','QC',42.0,48.37,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07'),
('electrical','NS',30.0,40.52,'https://www.jobbank.gc.ca/marketreport/wages-occupation/20684/ca','2026-12-07')
on conflict (trade, province_code) do update set median_wage=excluded.median_wage, high_wage=excluded.high_wage, checked_at=excluded.checked_at;
insert into public.payroll_burden (province_code, item, pct, source, effective_year) values
('CA','CPP employer (earnings $3,500-$74,600)',5.95,'https://www.taxcounter.ca/news/cpp-ei-2026',2026),
('CA','CPP2 employer (above first ceiling)',4.0,'https://www.taxcounter.ca/news/cpp-ei-2026',2026),
('CA','EI employer (1.4 x 1.63%)',2.282,'https://www.taxcounter.ca/news/cpp-ei-2026',2026),
('AB','WCB average (per $100 = %)',1.46,'https://www.wcb.ab.ca/assets/pdfs/employers/2026_Premium_Rates_Highlights.pdf',2026),
('AB','WCB industrial/commercial construction',1.81,'https://tools.tnaado.ca/canadian/wcb-alberta-premium-rate-lookup/',2026),
('AB','WCB residential general contractor',1.38,'https://tools.tnaado.ca/canadian/wcb-alberta-premium-rate-lookup/',2026),
('AB','WCB wood framing',5.27,'https://tools.tnaado.ca/canadian/wcb-alberta-premium-rate-lookup/',2026),
('AB','WCB mechanical contracting (plumbing/HVAC)',1.80,'https://tools.tnaado.ca/canadian/wcb-alberta-premium-rate-lookup/',2026),
('AB','WCB finishing carpentry',2.99,'https://tools.tnaado.ca/canadian/wcb-alberta-premium-rate-lookup/',2026)
on conflict do nothing;

-- Add a package with the company's province factor and buffers applied
create or replace function public.add_trade_package(p_estimate_id bigint, p_package_code text)
returns int language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid := public.current_company_id();
  v_prov text; v_remote boolean; v_factor numeric := 1; v_buf numeric := 0; v_start int; v_n int;
begin
  select coalesce(e.province_code, c.province_code), c.remote_site into v_prov, v_remote
  from public.estimates e join public.companies c on c.id = e.company_id
  where e.id = p_estimate_id and e.company_id = v_company;
  if not found then raise exception 'Estimate not found'; end if;

  select factor into v_factor from public.regional_factors where province_code = upper(v_prov);
  v_factor := coalesce(v_factor, 1);
  select coalesce(sum(pct),0) into v_buf from public.price_buffers
   where kind = 'materials' or (kind = 'remote' and v_remote);

  select coalesce(max(sort), -1) + 1 into v_start from public.estimate_items where estimate_id = p_estimate_id;
  insert into public.estimate_items (estimate_id, company_id, description, quantity, unit, material_unit_cost, labour_hours_per_unit, sort, data)
  select p_estimate_id, v_company,
         coalesce(o.description, l.description), l.quantity, l.unit,
         -- a company's own price is used as-is; defaults get province factor + buffers
         coalesce(o.material_unit_cost, round(l.material_unit_cost * v_factor * (1 + v_buf/100), 2)),
         coalesce(o.labour_hours_per_unit, l.labour_hours_per_unit),
         v_start + l.sort,
         jsonb_build_object('package_code', p_package_code, 'package_line_id', l.id,
                            'province', v_prov, 'factor', v_factor, 'buffer_pct', v_buf)
  from public.trade_package_lines l
  left join public.company_package_overrides o on o.line_id = l.id and o.company_id = v_company
  where l.package_code = p_package_code
  order by l.sort;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Unknown package %', p_package_code; end if;
  return v_n;
end $$;

-- Apply one AI proposal: records history, moves benchmark, rescales package line costs.
-- Called by the cron route (service role) for small moves, or by the owner after review.
create or replace function public.apply_price_update(p_queue_id bigint, p_status text default 'applied')
returns void language plpgsql security definer set search_path = '' as $$
declare r public.price_update_queue; v_old public.price_benchmarks; v_ratio numeric;
begin
  select * into r from public.price_update_queue where id = p_queue_id and status = 'pending' for update;
  if not found then raise exception 'Proposal % not pending', p_queue_id; end if;
  if coalesce(array_length(r.sources,1),0) = 0 then raise exception 'Proposal has no sources'; end if;

  select * into v_old from public.price_benchmarks where package_code = r.package_code and province_code = r.province_code;
  insert into public.price_history (table_name, row_key, old_value, new_value, changed_by)
  values ('price_benchmarks', r.package_code||'/'||r.province_code, to_jsonb(v_old), to_jsonb(r), coalesce(r.ai_model,'ai'));

  insert into public.price_benchmarks (package_code, province_code, low, typical, high, basis, sources, checked_at)
  values (r.package_code, r.province_code, r.proposed_low, r.proposed_typical, r.proposed_high, 'ai_update', r.sources, current_date)
  on conflict (package_code, province_code) do update
    set low=excluded.low, typical=excluded.typical, high=excluded.high, basis='ai_update', sources=excluded.sources, checked_at=current_date;

  -- Only the Western baseline moves the default package costs; province rows only inform factors.
  if r.province_code = 'WEST' and v_old.typical > 0 then
    v_ratio := r.proposed_typical / v_old.typical;
    insert into public.price_history (table_name, row_key, old_value, new_value, changed_by)
    select 'trade_package_lines', l.id::text, jsonb_build_object('material_unit_cost', l.material_unit_cost),
           jsonb_build_object('material_unit_cost', round(l.material_unit_cost * v_ratio, 2)), coalesce(r.ai_model,'ai')
    from public.trade_package_lines l where l.package_code = r.package_code;
    update public.trade_package_lines set material_unit_cost = round(material_unit_cost * v_ratio, 2)
    where package_code = r.package_code;
  end if;

  update public.price_update_queue set status = p_status, decided_at = now() where id = p_queue_id;
end $$;
revoke all on function public.apply_price_update(bigint, text) from public, anon, authenticated;
