CREATE OR REPLACE FUNCTION public.set_updated_at_timestamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.created_by IS DISTINCT FROM NEW.created_by AND NEW.created_by IS NULL THEN
    NEW.updated_at = OLD.updated_at;
  ELSE
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$fn$;
DO $body$
BEGIN
  IF to_regclass('public.cable_testing') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'cable_testing' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.cable_testing ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.cable_testing') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_cable_testing_updated_at ON public.cable_testing;
    CREATE TRIGGER trg_cable_testing_updated_at
      BEFORE UPDATE ON public.cable_testing
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.change_orders') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'change_orders' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.change_orders ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.change_orders') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_change_orders_updated_at ON public.change_orders;
    CREATE TRIGGER trg_change_orders_updated_at
      BEFORE UPDATE ON public.change_orders
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.commissioning') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'commissioning' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.commissioning ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.commissioning') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_commissioning_updated_at ON public.commissioning;
    CREATE TRIGGER trg_commissioning_updated_at
      BEFORE UPDATE ON public.commissioning
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.crew_schedule') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'crew_schedule' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.crew_schedule ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.crew_schedule') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_crew_schedule_updated_at ON public.crew_schedule;
    CREATE TRIGGER trg_crew_schedule_updated_at
      BEFORE UPDATE ON public.crew_schedule
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.crm') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'crm' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.crm ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.crm') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_crm_updated_at ON public.crm;
    CREATE TRIGGER trg_crm_updated_at
      BEFORE UPDATE ON public.crm
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.daily_logs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'daily_logs' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.daily_logs ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.daily_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_daily_logs_updated_at ON public.daily_logs;
    CREATE TRIGGER trg_daily_logs_updated_at
      BEFORE UPDATE ON public.daily_logs
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.defect_liability') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'defect_liability' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.defect_liability ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.defect_liability') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_defect_liability_updated_at ON public.defect_liability;
    CREATE TRIGGER trg_defect_liability_updated_at
      BEFORE UPDATE ON public.defect_liability
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.documents') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.documents ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.documents') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_documents_updated_at ON public.documents;
    CREATE TRIGGER trg_documents_updated_at
      BEFORE UPDATE ON public.documents
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.drawings') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'drawings' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.drawings ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.drawings') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_drawings_updated_at ON public.drawings;
    CREATE TRIGGER trg_drawings_updated_at
      BEFORE UPDATE ON public.drawings
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.employees') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.employees ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.employees') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
    CREATE TRIGGER trg_employees_updated_at
      BEFORE UPDATE ON public.employees
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.equipment') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'equipment' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.equipment ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.equipment') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_equipment_updated_at ON public.equipment;
    CREATE TRIGGER trg_equipment_updated_at
      BEFORE UPDATE ON public.equipment
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.equipment_rentals') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'equipment_rentals' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.equipment_rentals ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.equipment_rentals') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_equipment_rentals_updated_at ON public.equipment_rentals;
    CREATE TRIGGER trg_equipment_rentals_updated_at
      BEFORE UPDATE ON public.equipment_rentals
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.estimates') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'estimates' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.estimates ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.estimates') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_estimates_updated_at ON public.estimates;
    CREATE TRIGGER trg_estimates_updated_at
      BEFORE UPDATE ON public.estimates
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.field_logs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'field_logs' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.field_logs ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.field_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_field_logs_updated_at ON public.field_logs;
    CREATE TRIGGER trg_field_logs_updated_at
      BEFORE UPDATE ON public.field_logs
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.fleet') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fleet' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.fleet ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.fleet') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_fleet_updated_at ON public.fleet;
    CREATE TRIGGER trg_fleet_updated_at
      BEFORE UPDATE ON public.fleet
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.hiring') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'hiring' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.hiring ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.hiring') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_hiring_updated_at ON public.hiring;
    CREATE TRIGGER trg_hiring_updated_at
      BEFORE UPDATE ON public.hiring
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.inspections') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'inspections' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.inspections ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.inspections') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_inspections_updated_at ON public.inspections;
    CREATE TRIGGER trg_inspections_updated_at
      BEFORE UPDATE ON public.inspections
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.invoices') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.invoices ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.invoices') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.invoices;
    CREATE TRIGGER trg_invoices_updated_at
      BEFORE UPDATE ON public.invoices
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.job_costing') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'job_costing' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.job_costing ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.job_costing') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_job_costing_updated_at ON public.job_costing;
    CREATE TRIGGER trg_job_costing_updated_at
      BEFORE UPDATE ON public.job_costing
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.loto_permits') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'loto_permits' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.loto_permits ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.loto_permits') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_loto_permits_updated_at ON public.loto_permits;
    CREATE TRIGGER trg_loto_permits_updated_at
      BEFORE UPDATE ON public.loto_permits
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.maintenance') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'maintenance' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.maintenance ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.maintenance') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_maintenance_updated_at ON public.maintenance;
    CREATE TRIGGER trg_maintenance_updated_at
      BEFORE UPDATE ON public.maintenance
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.non_conformance') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'non_conformance' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.non_conformance ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.non_conformance') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_non_conformance_updated_at ON public.non_conformance;
    CREATE TRIGGER trg_non_conformance_updated_at
      BEFORE UPDATE ON public.non_conformance
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.payables') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payables' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.payables ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.payables') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_payables_updated_at ON public.payables;
    CREATE TRIGGER trg_payables_updated_at
      BEFORE UPDATE ON public.payables
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.progress_billing') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'progress_billing' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.progress_billing ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.progress_billing') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_progress_billing_updated_at ON public.progress_billing;
    CREATE TRIGGER trg_progress_billing_updated_at
      BEFORE UPDATE ON public.progress_billing
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.projects') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.projects ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.projects') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
    CREATE TRIGGER trg_projects_updated_at
      BEFORE UPDATE ON public.projects
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.proposals') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'proposals' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.proposals ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.proposals') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_proposals_updated_at ON public.proposals;
    CREATE TRIGGER trg_proposals_updated_at
      BEFORE UPDATE ON public.proposals
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.punch_list') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'punch_list' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.punch_list ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.punch_list') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_punch_list_updated_at ON public.punch_list;
    CREATE TRIGGER trg_punch_list_updated_at
      BEFORE UPDATE ON public.punch_list
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.purchase_orders') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.purchase_orders ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.purchase_orders') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_purchase_orders_updated_at ON public.purchase_orders;
    CREATE TRIGGER trg_purchase_orders_updated_at
      BEFORE UPDATE ON public.purchase_orders
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.quality_control') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quality_control' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.quality_control ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.quality_control') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_quality_control_updated_at ON public.quality_control;
    CREATE TRIGGER trg_quality_control_updated_at
      BEFORE UPDATE ON public.quality_control
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.receivables') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'receivables' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.receivables ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.receivables') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_receivables_updated_at ON public.receivables;
    CREATE TRIGGER trg_receivables_updated_at
      BEFORE UPDATE ON public.receivables
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.rfis') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rfis' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.rfis ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.rfis') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rfis_updated_at ON public.rfis;
    CREATE TRIGGER trg_rfis_updated_at
      BEFORE UPDATE ON public.rfis
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.rfp') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rfp' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.rfp ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.rfp') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rfp_updated_at ON public.rfp;
    CREATE TRIGGER trg_rfp_updated_at
      BEFORE UPDATE ON public.rfp
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.rfq') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rfq' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.rfq ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.rfq') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_rfq_updated_at ON public.rfq;
    CREATE TRIGGER trg_rfq_updated_at
      BEFORE UPDATE ON public.rfq
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.safety_inspections') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'safety_inspections' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.safety_inspections ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.safety_inspections') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_safety_inspections_updated_at ON public.safety_inspections;
    CREATE TRIGGER trg_safety_inspections_updated_at
      BEFORE UPDATE ON public.safety_inspections
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.safety_logs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'safety_logs' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.safety_logs ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.safety_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_safety_logs_updated_at ON public.safety_logs;
    CREATE TRIGGER trg_safety_logs_updated_at
      BEFORE UPDATE ON public.safety_logs
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.site_vault') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'site_vault' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.site_vault ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.site_vault') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_site_vault_updated_at ON public.site_vault;
    CREATE TRIGGER trg_site_vault_updated_at
      BEFORE UPDATE ON public.site_vault
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.sub_compliance') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sub_compliance' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.sub_compliance ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.sub_compliance') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_sub_compliance_updated_at ON public.sub_compliance;
    CREATE TRIGGER trg_sub_compliance_updated_at
      BEFORE UPDATE ON public.sub_compliance
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.submittals') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submittals' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.submittals ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.submittals') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_submittals_updated_at ON public.submittals;
    CREATE TRIGGER trg_submittals_updated_at
      BEFORE UPDATE ON public.submittals
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.tailgate_logs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tailgate_logs' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.tailgate_logs ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.tailgate_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_tailgate_logs_updated_at ON public.tailgate_logs;
    CREATE TRIGGER trg_tailgate_logs_updated_at
      BEFORE UPDATE ON public.tailgate_logs
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.tasks') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.tasks ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.tasks') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
    CREATE TRIGGER trg_tasks_updated_at
      BEFORE UPDATE ON public.tasks
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.timecards') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'timecards' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.timecards ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.timecards') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_timecards_updated_at ON public.timecards;
    CREATE TRIGGER trg_timecards_updated_at
      BEFORE UPDATE ON public.timecards
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.tool_crib') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tool_crib' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.tool_crib ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.tool_crib') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_tool_crib_updated_at ON public.tool_crib;
    CREATE TRIGGER trg_tool_crib_updated_at
      BEFORE UPDATE ON public.tool_crib
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.vendors') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'vendors' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.vendors ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.vendors') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_vendors_updated_at ON public.vendors;
    CREATE TRIGGER trg_vendors_updated_at
      BEFORE UPDATE ON public.vendors
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.warehouse_inventory') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'warehouse_inventory' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.warehouse_inventory ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.warehouse_inventory') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_warehouse_inventory_updated_at ON public.warehouse_inventory;
    CREATE TRIGGER trg_warehouse_inventory_updated_at
      BEFORE UPDATE ON public.warehouse_inventory
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;
DO $body$
BEGIN
  IF to_regclass('public.warranty') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'warranty' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.warranty ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
  END IF;
  IF to_regclass('public.warranty') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_warranty_updated_at ON public.warranty;
    CREATE TRIGGER trg_warranty_updated_at
      BEFORE UPDATE ON public.warranty
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_timestamp();
  END IF;
END
$body$;