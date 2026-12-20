// Cross-module links for project-controls and resources records, built only
// from what the record already carries: its project link, or a name/tag the
// other module's list search matches. No new columns — a link lands on the
// other list already filtered (?project=) or searched (?q=), so it works on
// records made before these links existed.

export interface RelatedLink {
  label: string;
  href: string;
}

type Row = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const search = (slug: string, term: string) => `/${slug}?q=${encodeURIComponent(term.slice(0, 100))}`;
const onProject = (slug: string, projectId: string) => `/${slug}?project=${encodeURIComponent(projectId)}`;

/** Sibling registers worth jumping to from a project-linked controls record. */
const PROJECT_SIBLINGS: [slug: string, label: string][] = [
  ['rfis', 'RFIs on this job'],
  ['submittals', 'Submittals'],
  ['drawings', 'Drawings'],
  ['documents', 'Documents'],
  ['commissioning', 'Commissioning'],
  ['cable-testing', 'Cable tests'],
  ['quality-control', 'QC'],
  ['non-conformance', 'NCRs'],
  ['tasks', 'Tasks'],
  ['punch-list', 'Punch list'],
];

const CONTROLS_WITH_PROJECT = new Set([
  'rfis', 'submittals', 'drawings', 'documents', 'commissioning', 'cable-testing',
  'quality-control', 'non-conformance', 'tasks', 'change-orders',
]);

/** Sibling field/safety registers worth jumping to from a project-linked field record. */
const FIELD_SIBLINGS: [slug: string, label: string][] = [
  ['daily-logs', 'Daily logs'],
  ['tailgate-logs', 'Tailgate meetings'],
  ['safety-inspections', 'Safety inspections'],
  ['safety-logs', 'Safety logs'],
  ['loto-permits', 'LOTO permits'],
  ['inspections', 'Inspections'],
  ['punch-list', 'Punch list'],
];

const FIELD_WITH_PROJECT = new Set(FIELD_SIBLINGS.map(([slug]) => slug));

/**
 * The related records worth one tap from this row. Empty for modules with
 * nothing to link to, and terms too short to search on are skipped so a link
 * never lands on a list filtered to noise.
 */
export function relatedLinksFor(slug: string, row: Row): RelatedLink[] {
  const links: RelatedLink[] = [];
  const add = (label: string, href: string) => {
    if (!links.some((l) => l.href === href)) links.push({ label, href });
  };
  const bySearch = (label: string, target: string, term: unknown) => {
    const t = text(term);
    if (t.length >= 2) add(label, search(target, t));
  };
  const projectId = text(row.project_id);

  if (CONTROLS_WITH_PROJECT.has(slug) && projectId) {
    add('Project hub', `/projects/${projectId}`);
  }

  if (FIELD_WITH_PROJECT.has(slug) && projectId) {
    add('Project hub', `/projects/${projectId}`);
    for (const [sibling, label] of FIELD_SIBLINGS) {
      if (sibling !== slug) add(label, onProject(sibling, projectId));
    }
  }

  switch (slug) {
    case 'rfq':
      bySearch('Other quotes for this request', 'rfq', row.title);
      bySearch('Supplier record', 'vendors', row.vendor);
      bySearch('POs to this supplier', 'purchase-orders', row.vendor);
      bySearch('Bills from this supplier', 'payables', row.vendor);
      break;
    case 'rfp':
      bySearch('Owner in clients', 'crm', row.owner_name);
      bySearch('Estimates for this', 'estimates', row.title);
      bySearch('Proposals for this', 'proposals', row.title);
      break;
    case 'defect-liability':
      bySearch('Warranty on this item', 'warranty', row.title);
      bySearch('Projects at this facility', 'projects', row.facility);
      bySearch('Punch items like this', 'punch-list', row.title);
      break;
    case 'warranty':
      bySearch('Commissioning for this tag', 'commissioning', row.equipment_tag);
      bySearch('Equipment with this tag', 'equipment', row.equipment_tag);
      bySearch('Maintenance on this tag', 'maintenance', row.equipment_tag);
      bySearch('Cable tests on this tag', 'cable-testing', row.equipment_tag);
      bySearch('Defects on this item', 'defect-liability', row.title);
      break;
    case 'site-vault':
      bySearch('Documents like this', 'documents', row.title);
      bySearch('Documents of this type', 'documents', row.document_type);
      break;
    case 'rfis':
      bySearch('Drawings with this number', 'drawings', row.rfi_number);
      break;
    case 'submittals':
      bySearch('Documents in this spec section', 'documents', row.spec_section);
      bySearch('Drawings for this', 'drawings', row.title);
      break;
    case 'drawings':
      bySearch('Submittals for this sheet', 'submittals', row.drawing_number || row.title);
      break;
    case 'documents':
      bySearch('Vault items like this', 'site-vault', row.title);
      break;
    case 'commissioning':
      bySearch('Warranty on this tag', 'warranty', row.equipment_tag);
      bySearch('Cable tests on this tag', 'cable-testing', row.equipment_tag);
      break;
    case 'cable-testing':
      bySearch('Commissioning on this tag', 'commissioning', row.cable_tag);
      bySearch('QC on this tag', 'quality-control', row.cable_tag);
      break;
    case 'quality-control':
      bySearch('Checker in employees', 'employees', row.checked_by);
      break;
    case 'non-conformance':
      bySearch('QC checks like this', 'quality-control', row.title);
      bySearch('Deficiencies like this', 'defect-liability', row.title);
      break;
    case 'vendors':
      bySearch('RFQs to them', 'rfq', row.title);
      bySearch('POs to them', 'purchase-orders', row.title);
      bySearch('Bills from them', 'payables', row.title);
      bySearch('Rentals from them', 'equipment-rentals', row.title);
      break;
    case 'sub-compliance':
      bySearch('Bills from them', 'payables', row.title);
      bySearch('POs to them', 'purchase-orders', row.title);
      break;
    case 'employees':
      bySearch('Their timecards', 'timecards', row.title);
      bySearch('Crew bookings', 'crew-schedule', row.title);
      bySearch('Tasks assigned to them', 'tasks', row.title);
      break;
    case 'hiring':
      bySearch('Employees in this role', 'employees', row.position);
      break;
    case 'equipment':
      bySearch('Maintenance on it', 'maintenance', row.asset_tag || row.title);
      bySearch('Warranty on it', 'warranty', row.asset_tag || row.title);
      bySearch('In the tool crib', 'tool-crib', row.title);
      break;
    case 'equipment-rentals':
      if (projectId) add('Project hub', `/projects/${projectId}`);
      bySearch('Supplier record', 'vendors', row.supplier);
      bySearch('Other rentals from them', 'equipment-rentals', row.supplier);
      break;
    case 'fleet':
      bySearch('Maintenance on it', 'maintenance', row.unit_number || row.title);
      break;
    case 'maintenance':
      bySearch('Owned equipment', 'equipment', row.asset);
      bySearch('Fleet', 'fleet', row.asset);
      bySearch('Tool crib', 'tool-crib', row.asset);
      bySearch('Warranty', 'warranty', row.asset);
      break;
    case 'tool-crib':
      bySearch('Holder in employees', 'employees', row.assigned_to);
      bySearch('Other tools they hold', 'tool-crib', row.assigned_to);
      bySearch('Equipment like this', 'equipment', row.title);
      break;
    case 'warehouse-inventory':
      bySearch('POs for it', 'purchase-orders', row.sku || row.title);
      bySearch('RFQs for it', 'rfq', row.sku || row.title);
      break;
  }
  // Sibling registers on the same job come after the record's own cross-links,
  // so a tag/number link is never pushed off the row by the generic ones.
  if (CONTROLS_WITH_PROJECT.has(slug) && projectId) {
    for (const [sibling, label] of PROJECT_SIBLINGS) {
      if (sibling !== slug) add(label, onProject(sibling, projectId));
    }
  }
  return links.slice(0, 10);
}
