SET local check_function_bodies = off;

REVOKE ALL ("contact") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("created_at") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("current_period_end") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("default_labour_rate") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("default_markup") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("default_tax") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("id") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("name") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("overtime_multiplier") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("province") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("subscription_status") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("trial_ends_at") ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("client_name") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("company_id") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("created_at") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("end_date") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("id") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("notes") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("proposal_id") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("start_date") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("status") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("title") ON TABLE "public"."projects" FROM "authenticated";

REVOKE ALL ("approved_at") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("approved_by") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("company_id") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("created_at") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("employee_id") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("employee_name") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("id") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("notes") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("overtime_hours") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("project_id") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("regular_hours") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("status") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("title") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("work_date") ON TABLE "public"."timecards" FROM "authenticated";

REVOKE ALL ("worker_user_id") ON TABLE "public"."timecards" FROM "authenticated";

DROP POLICY "alerts_select" ON "public"."alerts";

DROP POLICY "assemblies_delete" ON "public"."assemblies";

DROP POLICY "assemblies_insert" ON "public"."assemblies";

DROP POLICY "assemblies_select" ON "public"."assemblies";

DROP POLICY "assemblies_update" ON "public"."assemblies";

DROP POLICY "commissioning_delete" ON "public"."commissioning";

DROP POLICY "commissioning_insert" ON "public"."commissioning";

DROP POLICY "commissioning_select" ON "public"."commissioning";

DROP POLICY "commissioning_update" ON "public"."commissioning";

DROP POLICY "companies_select" ON "public"."companies";

DROP POLICY "companies_update" ON "public"."companies";

DROP POLICY "company_users_select" ON "public"."company_users";

DROP POLICY "crm_delete" ON "public"."crm";

DROP POLICY "crm_insert" ON "public"."crm";

DROP POLICY "crm_select" ON "public"."crm";

DROP POLICY "crm_update" ON "public"."crm";

DROP POLICY "daily_logs_delete" ON "public"."daily_logs";

DROP POLICY "daily_logs_insert" ON "public"."daily_logs";

DROP POLICY "daily_logs_select" ON "public"."daily_logs";

DROP POLICY "daily_logs_update" ON "public"."daily_logs";

DROP POLICY "documents_delete" ON "public"."documents";

DROP POLICY "documents_insert" ON "public"."documents";

DROP POLICY "documents_select" ON "public"."documents";

DROP POLICY "documents_update" ON "public"."documents";

DROP POLICY "drawings_delete" ON "public"."drawings";

DROP POLICY "drawings_insert" ON "public"."drawings";

DROP POLICY "drawings_select" ON "public"."drawings";

DROP POLICY "drawings_update" ON "public"."drawings";

DROP POLICY "employees_delete" ON "public"."employees";

DROP POLICY "employees_insert" ON "public"."employees";

DROP POLICY "employees_select" ON "public"."employees";

DROP POLICY "employees_update" ON "public"."employees";

DROP POLICY "equipment_delete" ON "public"."equipment";

DROP POLICY "equipment_insert" ON "public"."equipment";

DROP POLICY "equipment_select" ON "public"."equipment";

DROP POLICY "equipment_update" ON "public"."equipment";

DROP POLICY "estimate_items_delete" ON "public"."estimate_items";

DROP POLICY "estimate_items_insert" ON "public"."estimate_items";

DROP POLICY "estimate_items_select" ON "public"."estimate_items";

DROP POLICY "estimate_items_update" ON "public"."estimate_items";

DROP POLICY "estimates_delete" ON "public"."estimates";

DROP POLICY "estimates_insert" ON "public"."estimates";

DROP POLICY "estimates_select" ON "public"."estimates";

DROP POLICY "estimates_update" ON "public"."estimates";

DROP POLICY "fleet_delete" ON "public"."fleet";

DROP POLICY "fleet_insert" ON "public"."fleet";

DROP POLICY "fleet_select" ON "public"."fleet";

DROP POLICY "fleet_update" ON "public"."fleet";

DROP POLICY "hiring_delete" ON "public"."hiring";

DROP POLICY "hiring_insert" ON "public"."hiring";

DROP POLICY "hiring_select" ON "public"."hiring";

DROP POLICY "hiring_update" ON "public"."hiring";

DROP POLICY "inspections_delete" ON "public"."inspections";

DROP POLICY "inspections_insert" ON "public"."inspections";

DROP POLICY "inspections_select" ON "public"."inspections";

DROP POLICY "inspections_update" ON "public"."inspections";

DROP POLICY "invoices_delete" ON "public"."invoices";

DROP POLICY "invoices_insert" ON "public"."invoices";

DROP POLICY "invoices_select" ON "public"."invoices";

DROP POLICY "invoices_update" ON "public"."invoices";

DROP POLICY "job_costing_delete" ON "public"."job_costing";

DROP POLICY "job_costing_insert" ON "public"."job_costing";

DROP POLICY "job_costing_select" ON "public"."job_costing";

DROP POLICY "job_costing_update" ON "public"."job_costing";

DROP POLICY "maintenance_delete" ON "public"."maintenance";

DROP POLICY "maintenance_insert" ON "public"."maintenance";

DROP POLICY "maintenance_select" ON "public"."maintenance";

DROP POLICY "maintenance_update" ON "public"."maintenance";

DROP POLICY "payables_delete" ON "public"."payables";

DROP POLICY "payables_insert" ON "public"."payables";

DROP POLICY "payables_select" ON "public"."payables";

DROP POLICY "payables_update" ON "public"."payables";

DROP POLICY "projects_delete" ON "public"."projects";

DROP POLICY "projects_insert" ON "public"."projects";

DROP POLICY "projects_select" ON "public"."projects";

DROP POLICY "projects_update" ON "public"."projects";

DROP POLICY "proposals_delete" ON "public"."proposals";

DROP POLICY "proposals_insert" ON "public"."proposals";

DROP POLICY "proposals_select" ON "public"."proposals";

DROP POLICY "proposals_update" ON "public"."proposals";

DROP POLICY "purchase_orders_delete" ON "public"."purchase_orders";

DROP POLICY "purchase_orders_insert" ON "public"."purchase_orders";

DROP POLICY "purchase_orders_select" ON "public"."purchase_orders";

DROP POLICY "purchase_orders_update" ON "public"."purchase_orders";

DROP POLICY "receivables_delete" ON "public"."receivables";

DROP POLICY "receivables_insert" ON "public"."receivables";

DROP POLICY "receivables_select" ON "public"."receivables";

DROP POLICY "receivables_update" ON "public"."receivables";

DROP POLICY "rfis_delete" ON "public"."rfis";

DROP POLICY "rfis_insert" ON "public"."rfis";

DROP POLICY "rfis_select" ON "public"."rfis";

DROP POLICY "rfis_update" ON "public"."rfis";

DROP POLICY "rfp_delete" ON "public"."rfp";

DROP POLICY "rfp_insert" ON "public"."rfp";

DROP POLICY "rfp_select" ON "public"."rfp";

DROP POLICY "rfp_update" ON "public"."rfp";

DROP POLICY "rfq_delete" ON "public"."rfq";

DROP POLICY "rfq_insert" ON "public"."rfq";

DROP POLICY "rfq_select" ON "public"."rfq";

DROP POLICY "rfq_update" ON "public"."rfq";

DROP POLICY "submittals_delete" ON "public"."submittals";

DROP POLICY "submittals_insert" ON "public"."submittals";

DROP POLICY "submittals_select" ON "public"."submittals";

DROP POLICY "submittals_update" ON "public"."submittals";

DROP POLICY "tasks_delete" ON "public"."tasks";

DROP POLICY "tasks_insert" ON "public"."tasks";

DROP POLICY "tasks_select" ON "public"."tasks";

DROP POLICY "tasks_update" ON "public"."tasks";

DROP POLICY "timecards_delete" ON "public"."timecards";

DROP POLICY "timecards_insert" ON "public"."timecards";

DROP POLICY "timecards_select" ON "public"."timecards";

DROP POLICY "timecards_update" ON "public"."timecards";

DROP POLICY "vendors_delete" ON "public"."vendors";

DROP POLICY "vendors_insert" ON "public"."vendors";

DROP POLICY "vendors_select" ON "public"."vendors";

DROP POLICY "vendors_update" ON "public"."vendors";

DROP POLICY "warranty_delete" ON "public"."warranty";

DROP POLICY "warranty_insert" ON "public"."warranty";

DROP POLICY "warranty_select" ON "public"."warranty";

DROP POLICY "warranty_update" ON "public"."warranty";

DROP POLICY "job_photos_delete" ON "storage"."objects";

DROP POLICY "job_photos_insert" ON "storage"."objects";

DROP POLICY "job_photos_select" ON "storage"."objects";

DROP POLICY "safety_photos_delete" ON "storage"."objects";

DROP POLICY "safety_photos_insert" ON "storage"."objects";

DROP TRIGGER "assemblies_updated" ON "public"."assemblies";

DROP TRIGGER "commissioning_0_company" ON "public"."commissioning";

DROP TRIGGER "commissioning_links" ON "public"."commissioning";

DROP TRIGGER "commissioning_updated" ON "public"."commissioning";

DROP TRIGGER "crm_0_company" ON "public"."crm";

DROP TRIGGER "crm_updated" ON "public"."crm";

DROP TRIGGER "daily_logs_0_company" ON "public"."daily_logs";

DROP TRIGGER "daily_logs_alerts" ON "public"."daily_logs";

DROP TRIGGER "daily_logs_finite_dates" ON "public"."daily_logs";

DROP TRIGGER "daily_logs_guard" ON "public"."daily_logs";

DROP TRIGGER "daily_logs_links" ON "public"."daily_logs";

DROP TRIGGER "daily_logs_updated_creator" ON "public"."daily_logs";

DROP TRIGGER "daily_logs_updated" ON "public"."daily_logs";

DROP TRIGGER "documents_0_company" ON "public"."documents";

DROP TRIGGER "documents_links" ON "public"."documents";

DROP TRIGGER "documents_updated" ON "public"."documents";

DROP TRIGGER "drawings_0_company" ON "public"."drawings";

DROP TRIGGER "drawings_links" ON "public"."drawings";

DROP TRIGGER "drawings_updated" ON "public"."drawings";

DROP TRIGGER "employees_0_company" ON "public"."employees";

DROP TRIGGER "employees_alerts" ON "public"."employees";

DROP TRIGGER "employees_finite_dates" ON "public"."employees";

DROP TRIGGER "employees_pay_guard" ON "public"."employees";

DROP TRIGGER "employees_updated" ON "public"."employees";

DROP TRIGGER "equipment_0_company" ON "public"."equipment";

DROP TRIGGER "equipment_updated" ON "public"."equipment";

DROP TRIGGER "estimate_items_deleted" ON "public"."estimate_items";

DROP TRIGGER "estimate_items_inserted" ON "public"."estimate_items";

DROP TRIGGER "estimate_items_updated" ON "public"."estimate_items";

DROP TRIGGER "estimates_0_company" ON "public"."estimates";

DROP TRIGGER "estimates_alerts" ON "public"."estimates";

DROP TRIGGER "estimates_defaults" ON "public"."estimates";

DROP TRIGGER "estimates_finite_dates" ON "public"."estimates";

DROP TRIGGER "estimates_links" ON "public"."estimates";

DROP TRIGGER "estimates_sync_proposals" ON "public"."estimates";

DROP TRIGGER "estimates_total" ON "public"."estimates";

DROP TRIGGER "estimates_updated" ON "public"."estimates";

DROP TRIGGER "fleet_0_company" ON "public"."fleet";

DROP TRIGGER "fleet_updated" ON "public"."fleet";

DROP TRIGGER "hiring_0_company" ON "public"."hiring";

DROP TRIGGER "hiring_updated" ON "public"."hiring";

DROP TRIGGER "inspections_0_company" ON "public"."inspections";

DROP TRIGGER "inspections_alerts" ON "public"."inspections";

DROP TRIGGER "inspections_finite_dates" ON "public"."inspections";

DROP TRIGGER "inspections_links" ON "public"."inspections";

DROP TRIGGER "inspections_updated" ON "public"."inspections";

DROP TRIGGER "invoices_alerts" ON "public"."invoices";

DROP TRIGGER "invoices_cost_del" ON "public"."invoices";

DROP TRIGGER "invoices_cost_ins" ON "public"."invoices";

DROP TRIGGER "invoices_cost_upd" ON "public"."invoices";

DROP TRIGGER "invoices_finite_dates" ON "public"."invoices";

DROP TRIGGER "invoices_guard" ON "public"."invoices";

DROP TRIGGER "invoices_links" ON "public"."invoices";

DROP TRIGGER "invoices_send_contract" ON "public"."invoices";

DROP TRIGGER "invoices_sync" ON "public"."invoices";

DROP TRIGGER "invoices_updated" ON "public"."invoices";

DROP TRIGGER "job_costing_0_company" ON "public"."job_costing";

DROP TRIGGER "job_costing_delete_guard" ON "public"."job_costing";

DROP TRIGGER "job_costing_links" ON "public"."job_costing";

DROP TRIGGER "job_costing_updated" ON "public"."job_costing";

DROP TRIGGER "maintenance_0_company" ON "public"."maintenance";

DROP TRIGGER "maintenance_alerts" ON "public"."maintenance";

DROP TRIGGER "maintenance_finite_dates" ON "public"."maintenance";

DROP TRIGGER "maintenance_updated" ON "public"."maintenance";

DROP TRIGGER "payables_0_company" ON "public"."payables";

DROP TRIGGER "payables_alerts" ON "public"."payables";

DROP TRIGGER "payables_cost_del" ON "public"."payables";

DROP TRIGGER "payables_cost_ins" ON "public"."payables";

DROP TRIGGER "payables_cost_upd" ON "public"."payables";

DROP TRIGGER "payables_finite_dates" ON "public"."payables";

DROP TRIGGER "payables_links" ON "public"."payables";

DROP TRIGGER "payables_updated" ON "public"."payables";

DROP TRIGGER "projects_0_company" ON "public"."projects";

DROP TRIGGER "projects_alerts" ON "public"."projects";

DROP TRIGGER "projects_contract" ON "public"."projects";

DROP TRIGGER "projects_cost_ins" ON "public"."projects";

DROP TRIGGER "projects_cost_upd" ON "public"."projects";

DROP TRIGGER "projects_finite_dates" ON "public"."projects";

DROP TRIGGER "projects_links" ON "public"."projects";

DROP TRIGGER "projects_updated" ON "public"."projects";

DROP TRIGGER "proposals_0_company" ON "public"."proposals";

DROP TRIGGER "proposals_alerts" ON "public"."proposals";

DROP TRIGGER "proposals_finite_dates" ON "public"."proposals";

DROP TRIGGER "proposals_guard" ON "public"."proposals";

DROP TRIGGER "proposals_links" ON "public"."proposals";

DROP TRIGGER "proposals_updated" ON "public"."proposals";

DROP TRIGGER "purchase_orders_0_company" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_alerts" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_cost_del" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_cost_ins" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_cost_upd" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_finite_dates" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_links" ON "public"."purchase_orders";

DROP TRIGGER "purchase_orders_updated" ON "public"."purchase_orders";

DROP TRIGGER "receivables_0_company" ON "public"."receivables";

DROP TRIGGER "receivables_alerts" ON "public"."receivables";

DROP TRIGGER "receivables_finite_dates" ON "public"."receivables";

DROP TRIGGER "receivables_guard" ON "public"."receivables";

DROP TRIGGER "receivables_links" ON "public"."receivables";

DROP TRIGGER "receivables_updated" ON "public"."receivables";

DROP TRIGGER "rfis_0_company" ON "public"."rfis";

DROP TRIGGER "rfis_alerts" ON "public"."rfis";

DROP TRIGGER "rfis_finite_dates" ON "public"."rfis";

DROP TRIGGER "rfis_links" ON "public"."rfis";

DROP TRIGGER "rfis_updated" ON "public"."rfis";

DROP TRIGGER "rfp_0_company" ON "public"."rfp";

DROP TRIGGER "rfp_alerts" ON "public"."rfp";

DROP TRIGGER "rfp_finite_dates" ON "public"."rfp";

DROP TRIGGER "rfp_updated" ON "public"."rfp";

DROP TRIGGER "rfq_0_company" ON "public"."rfq";

DROP TRIGGER "rfq_alerts" ON "public"."rfq";

DROP TRIGGER "rfq_finite_dates" ON "public"."rfq";

DROP TRIGGER "rfq_updated" ON "public"."rfq";

DROP TRIGGER "site_vault_0_company" ON "public"."site_vault";

DROP TRIGGER "submittals_0_company" ON "public"."submittals";

DROP TRIGGER "submittals_alerts" ON "public"."submittals";

DROP TRIGGER "submittals_finite_dates" ON "public"."submittals";

DROP TRIGGER "submittals_links" ON "public"."submittals";

DROP TRIGGER "submittals_updated" ON "public"."submittals";

DROP TRIGGER "tasks_0_company" ON "public"."tasks";

DROP TRIGGER "tasks_alerts" ON "public"."tasks";

DROP TRIGGER "tasks_finite_dates" ON "public"."tasks";

DROP TRIGGER "tasks_links" ON "public"."tasks";

DROP TRIGGER "tasks_updated" ON "public"."tasks";

DROP TRIGGER "timecards_alerts" ON "public"."timecards";

DROP TRIGGER "timecards_cost_del" ON "public"."timecards";

DROP TRIGGER "timecards_cost_ins" ON "public"."timecards";

DROP TRIGGER "timecards_cost_upd" ON "public"."timecards";

DROP TRIGGER "timecards_finite_dates" ON "public"."timecards";

DROP TRIGGER "timecards_guard" ON "public"."timecards";

DROP TRIGGER "timecards_links" ON "public"."timecards";

DROP TRIGGER "vendors_0_company" ON "public"."vendors";

DROP TRIGGER "vendors_alerts" ON "public"."vendors";

DROP TRIGGER "vendors_finite_dates" ON "public"."vendors";

DROP TRIGGER "vendors_updated" ON "public"."vendors";

DROP TRIGGER "warranty_0_company" ON "public"."warranty";

DROP TRIGGER "warranty_alerts" ON "public"."warranty";

DROP TRIGGER "warranty_finite_dates" ON "public"."warranty";

DROP TRIGGER "warranty_updated" ON "public"."warranty";

DROP INDEX "public"."assemblies_company_name_idx";

DROP INDEX "public"."commissioning_company_idx";

DROP INDEX "public"."commissioning_project_id_idx";

DROP INDEX "public"."company_users_company_idx";

DROP INDEX "public"."crm_company_idx";

DROP INDEX "public"."daily_logs_company_idx";

DROP INDEX "public"."daily_logs_project_id_idx";

DROP INDEX "public"."documents_company_idx";

DROP INDEX "public"."documents_project_id_idx";

DROP INDEX "public"."drawings_company_idx";

DROP INDEX "public"."drawings_project_id_idx";

DROP INDEX "public"."employees_company_idx";

DROP INDEX "public"."equipment_company_idx";

DROP INDEX "public"."estimate_items_estimate_idx";

DROP INDEX "public"."estimates_client_id_idx";

DROP INDEX "public"."estimates_company_idx";

DROP INDEX "public"."estimates_project_id_idx";

DROP INDEX "public"."fleet_company_idx";

DROP INDEX "public"."hiring_company_idx";

DROP INDEX "public"."inspections_company_idx";

DROP INDEX "public"."inspections_project_id_idx";

DROP INDEX "public"."invoices_client_id_idx";

DROP INDEX "public"."invoices_company_idx";

DROP INDEX "public"."invoices_number_idx";

DROP INDEX "public"."invoices_project_id_idx";

DROP INDEX "public"."invoices_project_status_idx";

DROP INDEX "public"."job_costing_company_idx";

DROP INDEX "public"."job_costing_project_id_idx";

DROP INDEX "public"."job_costing_project_unique";

DROP INDEX "public"."maintenance_company_idx";

DROP INDEX "public"."payables_company_idx";

DROP INDEX "public"."payables_project_id_idx";

DROP INDEX "public"."payables_project_status_idx";

DROP INDEX "public"."payables_purchase_order_id_idx";

DROP INDEX "public"."projects_client_id_idx";

DROP INDEX "public"."projects_company_idx";

DROP INDEX "public"."projects_estimate_id_idx";

DROP INDEX "public"."projects_proposal_id_idx";

DROP INDEX "public"."projects_proposal_unique";

DROP INDEX "public"."proposals_client_id_idx";

DROP INDEX "public"."proposals_company_idx";

DROP INDEX "public"."proposals_estimate_id_idx";

DROP INDEX "public"."proposals_estimate_unique";

DROP INDEX "public"."proposals_project_id_idx";

DROP INDEX "public"."purchase_orders_company_idx";

DROP INDEX "public"."purchase_orders_project_id_idx";

DROP INDEX "public"."receivables_company_idx";

DROP INDEX "public"."receivables_invoice_id_idx";

DROP INDEX "public"."receivables_invoice_unique";

DROP INDEX "public"."receivables_project_id_idx";

DROP INDEX "public"."rfis_company_idx";

DROP INDEX "public"."rfis_project_id_idx";

DROP INDEX "public"."rfp_company_idx";

DROP INDEX "public"."rfq_company_idx";

DROP INDEX "public"."submittals_company_idx";

DROP INDEX "public"."submittals_project_id_idx";

DROP INDEX "public"."tasks_company_idx";

DROP INDEX "public"."tasks_project_id_idx";

DROP INDEX "public"."timecards_company_date_idx";

DROP INDEX "public"."timecards_company_idx";

DROP INDEX "public"."timecards_employee_id_idx";

DROP INDEX "public"."timecards_project_id_idx";

DROP INDEX "public"."timecards_project_status_idx";

DROP INDEX "public"."timecards_worker_idx";

DROP INDEX "public"."vendors_company_idx";

DROP INDEX "public"."warranty_company_idx";

ALTER TABLE "public"."ai_usage"
  DROP CONSTRAINT "ai_usage_company_id_fkey";

ALTER TABLE "public"."assemblies"
  DROP CONSTRAINT "assemblies_category_check";

ALTER TABLE "public"."assemblies"
  DROP CONSTRAINT "assemblies_created_by_fkey";

ALTER TABLE "public"."assemblies"
  DROP CONSTRAINT "assemblies_name_check";

ALTER TABLE "public"."assembly_lines"
  DROP CONSTRAINT "assembly_lines_assembly_id_fkey";

ALTER TABLE "public"."assembly_lines"
  DROP CONSTRAINT "assembly_lines_company_id_fkey";

ALTER TABLE "public"."automation_events"
  DROP CONSTRAINT "automation_events_company_id_fkey";

ALTER TABLE "public"."cable_testing"
  DROP CONSTRAINT "cable_testing_company_id_fkey";

ALTER TABLE "public"."cable_testing"
  DROP CONSTRAINT "cable_testing_created_by_fkey";

ALTER TABLE "public"."cable_testing"
  DROP CONSTRAINT "cable_testing_project_id_fkey";

ALTER TABLE "public"."change_orders"
  DROP CONSTRAINT "change_orders_company_id_fkey";

ALTER TABLE "public"."change_orders"
  DROP CONSTRAINT "change_orders_created_by_fkey";

ALTER TABLE "public"."change_orders"
  DROP CONSTRAINT "change_orders_invoice_id_fkey";

ALTER TABLE "public"."change_orders"
  DROP CONSTRAINT "change_orders_project_id_fkey";

ALTER TABLE "public"."commissioning"
  DROP CONSTRAINT "commissioning_created_by_fkey";

ALTER TABLE "public"."commissioning"
  DROP CONSTRAINT "commissioning_project_id_fkey";

ALTER TABLE "public"."commissioning"
  DROP CONSTRAINT "commissioning_title_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_address_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_contact_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_default_holdback_pct_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_default_labour_rate_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_default_markup_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_default_tax_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_default_terms_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_email_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_overtime_multiplier_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_phone_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_province_check";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_stripe_customer_id_key";

ALTER TABLE "public"."companies"
  DROP CONSTRAINT "companies_tax_number_check";

ALTER TABLE "public"."company_counters"
  DROP CONSTRAINT "company_counters_company_id_fkey";

ALTER TABLE "public"."company_users"
  DROP CONSTRAINT "company_users_pkey";

ALTER TABLE "public"."company_users"
  DROP CONSTRAINT "company_users_role_check";

ALTER TABLE "public"."company_users"
  DROP CONSTRAINT "company_users_user_id_fkey";

ALTER TABLE "public"."crew_schedule"
  DROP CONSTRAINT "crew_schedule_company_id_fkey";

ALTER TABLE "public"."crew_schedule"
  DROP CONSTRAINT "crew_schedule_created_by_fkey";

ALTER TABLE "public"."crew_schedule"
  DROP CONSTRAINT "crew_schedule_project_id_fkey";

ALTER TABLE "public"."crm"
  DROP CONSTRAINT "crm_created_by_fkey";

ALTER TABLE "public"."crm"
  DROP CONSTRAINT "crm_title_check";

ALTER TABLE "public"."daily_logs"
  DROP CONSTRAINT "daily_logs_created_by_fkey";

ALTER TABLE "public"."daily_logs"
  DROP CONSTRAINT "daily_logs_project_id_fkey";

ALTER TABLE "public"."daily_logs"
  DROP CONSTRAINT "daily_logs_signature_check";

ALTER TABLE "public"."daily_logs"
  DROP CONSTRAINT "daily_logs_signed_by_check";

ALTER TABLE "public"."daily_logs"
  DROP CONSTRAINT "daily_logs_title_check";

ALTER TABLE "public"."defect_liability"
  DROP CONSTRAINT "defect_liability_company_id_fkey";

ALTER TABLE "public"."defect_liability"
  DROP CONSTRAINT "defect_liability_created_by_fkey";

ALTER TABLE "public"."digest_sends"
  DROP CONSTRAINT "digest_sends_company_id_fkey";

ALTER TABLE "public"."digest_sends"
  DROP CONSTRAINT "digest_sends_user_id_fkey";

ALTER TABLE "public"."documents"
  DROP CONSTRAINT "documents_created_by_fkey";

ALTER TABLE "public"."documents"
  DROP CONSTRAINT "documents_project_id_fkey";

ALTER TABLE "public"."documents"
  DROP CONSTRAINT "documents_title_check";

ALTER TABLE "public"."drawings"
  DROP CONSTRAINT "drawings_created_by_fkey";

ALTER TABLE "public"."drawings"
  DROP CONSTRAINT "drawings_project_id_fkey";

ALTER TABLE "public"."drawings"
  DROP CONSTRAINT "drawings_title_check";

ALTER TABLE "public"."employees"
  DROP CONSTRAINT "employees_created_by_fkey";

ALTER TABLE "public"."employees"
  DROP CONSTRAINT "employees_title_check";

ALTER TABLE "public"."equipment"
  DROP CONSTRAINT "equipment_created_by_fkey";

ALTER TABLE "public"."equipment"
  DROP CONSTRAINT "equipment_title_check";

ALTER TABLE "public"."equipment_rentals"
  DROP CONSTRAINT "equipment_rentals_company_id_fkey";

ALTER TABLE "public"."equipment_rentals"
  DROP CONSTRAINT "equipment_rentals_created_by_fkey";

ALTER TABLE "public"."equipment_rentals"
  DROP CONSTRAINT "equipment_rentals_project_id_fkey";

ALTER TABLE "public"."estimate_items"
  DROP CONSTRAINT "estimate_items_description_check";

ALTER TABLE "public"."estimate_items"
  DROP CONSTRAINT "estimate_items_estimate_id_fkey";

ALTER TABLE "public"."estimate_items"
  DROP CONSTRAINT "estimate_items_labour_hours_per_unit_check";

ALTER TABLE "public"."estimate_items"
  DROP CONSTRAINT "estimate_items_material_unit_cost_check";

ALTER TABLE "public"."estimate_items"
  DROP CONSTRAINT "estimate_items_quantity_check";

ALTER TABLE "public"."estimate_items"
  DROP CONSTRAINT "estimate_items_unit_check";

ALTER TABLE "public"."estimates"
  DROP CONSTRAINT "estimates_client_id_fkey";

ALTER TABLE "public"."estimates"
  DROP CONSTRAINT "estimates_created_by_fkey";

ALTER TABLE "public"."estimates"
  DROP CONSTRAINT "estimates_project_id_fkey";

ALTER TABLE "public"."estimates"
  DROP CONSTRAINT "estimates_rates_check";

ALTER TABLE "public"."estimates"
  DROP CONSTRAINT "estimates_title_check";

ALTER TABLE "public"."field_logs"
  DROP CONSTRAINT "field_logs_company_id_fkey";

ALTER TABLE "public"."field_logs"
  DROP CONSTRAINT "field_logs_created_by_fkey";

ALTER TABLE "public"."field_logs"
  DROP CONSTRAINT "field_logs_project_id_fkey";

ALTER TABLE "public"."fleet"
  DROP CONSTRAINT "fleet_created_by_fkey";

ALTER TABLE "public"."fleet"
  DROP CONSTRAINT "fleet_title_check";

ALTER TABLE "public"."hiring"
  DROP CONSTRAINT "hiring_created_by_fkey";

ALTER TABLE "public"."hiring"
  DROP CONSTRAINT "hiring_title_check";

ALTER TABLE "public"."inspections"
  DROP CONSTRAINT "inspections_created_by_fkey";

ALTER TABLE "public"."inspections"
  DROP CONSTRAINT "inspections_project_id_fkey";

ALTER TABLE "public"."inspections"
  DROP CONSTRAINT "inspections_title_check";

ALTER TABLE "public"."invitations"
  DROP CONSTRAINT "invitations_company_id_fkey";

ALTER TABLE "public"."invitations"
  DROP CONSTRAINT "invitations_invited_by_fkey";

ALTER TABLE "public"."invoices"
  DROP CONSTRAINT "invoices_client_id_fkey";

ALTER TABLE "public"."invoices"
  DROP CONSTRAINT "invoices_created_by_fkey";

ALTER TABLE "public"."invoices"
  DROP CONSTRAINT "invoices_project_id_fkey";

ALTER TABLE "public"."invoices"
  DROP CONSTRAINT "invoices_title_check";

ALTER TABLE "public"."job_cost_entries"
  DROP CONSTRAINT "job_cost_entries_company_id_fkey";

ALTER TABLE "public"."job_cost_entries"
  DROP CONSTRAINT "job_cost_entries_created_by_fkey";

ALTER TABLE "public"."job_cost_entries"
  DROP CONSTRAINT "job_cost_entries_project_id_fkey";

ALTER TABLE "public"."job_costing"
  DROP CONSTRAINT "job_costing_company_id_fkey";

ALTER TABLE "public"."job_costing"
  DROP CONSTRAINT "job_costing_created_by_fkey";

ALTER TABLE "public"."job_costing"
  DROP CONSTRAINT "job_costing_project_id_fkey";

ALTER TABLE "public"."job_costing"
  DROP CONSTRAINT "job_costing_title_check";

ALTER TABLE "public"."leads"
  DROP CONSTRAINT "leads_billing_check";

ALTER TABLE "public"."leads"
  DROP CONSTRAINT "leads_company_check";

ALTER TABLE "public"."leads"
  DROP CONSTRAINT "leads_email_check";

ALTER TABLE "public"."leads"
  DROP CONSTRAINT "leads_name_check";

ALTER TABLE "public"."leads"
  DROP CONSTRAINT "leads_phone_check";

ALTER TABLE "public"."leads"
  DROP CONSTRAINT "leads_tier_check";

ALTER TABLE "public"."loto_permits"
  DROP CONSTRAINT "loto_permits_company_id_fkey";

ALTER TABLE "public"."loto_permits"
  DROP CONSTRAINT "loto_permits_created_by_fkey";

ALTER TABLE "public"."loto_permits"
  DROP CONSTRAINT "loto_permits_project_id_fkey";

ALTER TABLE "public"."maintenance"
  DROP CONSTRAINT "maintenance_created_by_fkey";

ALTER TABLE "public"."maintenance"
  DROP CONSTRAINT "maintenance_title_check";

ALTER TABLE "public"."non_conformance"
  DROP CONSTRAINT "non_conformance_company_id_fkey";

ALTER TABLE "public"."non_conformance"
  DROP CONSTRAINT "non_conformance_created_by_fkey";

ALTER TABLE "public"."non_conformance"
  DROP CONSTRAINT "non_conformance_project_id_fkey";

ALTER TABLE "public"."payables"
  DROP CONSTRAINT "payables_created_by_fkey";

ALTER TABLE "public"."payables"
  DROP CONSTRAINT "payables_project_id_fkey";

ALTER TABLE "public"."payables"
  DROP CONSTRAINT "payables_purchase_order_id_fkey";

ALTER TABLE "public"."payables"
  DROP CONSTRAINT "payables_title_check";

ALTER TABLE "public"."progress_billing"
  DROP CONSTRAINT "progress_billing_company_id_fkey";

ALTER TABLE "public"."progress_billing"
  DROP CONSTRAINT "progress_billing_created_by_fkey";

ALTER TABLE "public"."progress_billing"
  DROP CONSTRAINT "progress_billing_invoice_id_fkey";

ALTER TABLE "public"."progress_billing"
  DROP CONSTRAINT "progress_billing_project_id_fkey";

ALTER TABLE "public"."projects"
  DROP CONSTRAINT "projects_client_id_fkey";

ALTER TABLE "public"."projects"
  DROP CONSTRAINT "projects_company_id_fkey";

ALTER TABLE "public"."projects"
  DROP CONSTRAINT "projects_created_by_fkey";

ALTER TABLE "public"."projects"
  DROP CONSTRAINT "projects_estimate_id_fkey";

ALTER TABLE "public"."projects"
  DROP CONSTRAINT "projects_proposal_id_fkey";

ALTER TABLE "public"."projects"
  DROP CONSTRAINT "projects_title_check";

ALTER TABLE "public"."proposals"
  DROP CONSTRAINT "proposals_client_id_fkey";

ALTER TABLE "public"."proposals"
  DROP CONSTRAINT "proposals_created_by_fkey";

ALTER TABLE "public"."proposals"
  DROP CONSTRAINT "proposals_estimate_id_fkey";

ALTER TABLE "public"."proposals"
  DROP CONSTRAINT "proposals_project_id_fkey";

ALTER TABLE "public"."proposals"
  DROP CONSTRAINT "proposals_title_check";

ALTER TABLE "public"."punch_list"
  DROP CONSTRAINT "punch_list_company_id_fkey";

ALTER TABLE "public"."punch_list"
  DROP CONSTRAINT "punch_list_created_by_fkey";

ALTER TABLE "public"."punch_list"
  DROP CONSTRAINT "punch_list_project_id_fkey";

ALTER TABLE "public"."purchase_orders"
  DROP CONSTRAINT "purchase_orders_created_by_fkey";

ALTER TABLE "public"."purchase_orders"
  DROP CONSTRAINT "purchase_orders_project_id_fkey";

ALTER TABLE "public"."purchase_orders"
  DROP CONSTRAINT "purchase_orders_title_check";

ALTER TABLE "public"."quality_control"
  DROP CONSTRAINT "quality_control_company_id_fkey";

ALTER TABLE "public"."quality_control"
  DROP CONSTRAINT "quality_control_created_by_fkey";

ALTER TABLE "public"."quality_control"
  DROP CONSTRAINT "quality_control_project_id_fkey";

ALTER TABLE "public"."receivables"
  DROP CONSTRAINT "receivables_created_by_fkey";

ALTER TABLE "public"."receivables"
  DROP CONSTRAINT "receivables_invoice_id_fkey";

ALTER TABLE "public"."receivables"
  DROP CONSTRAINT "receivables_project_id_fkey";

ALTER TABLE "public"."receivables"
  DROP CONSTRAINT "receivables_title_check";

ALTER TABLE "public"."rfis"
  DROP CONSTRAINT "rfis_created_by_fkey";

ALTER TABLE "public"."rfis"
  DROP CONSTRAINT "rfis_project_id_fkey";

ALTER TABLE "public"."rfis"
  DROP CONSTRAINT "rfis_title_check";

ALTER TABLE "public"."rfp"
  DROP CONSTRAINT "rfp_created_by_fkey";

ALTER TABLE "public"."rfp"
  DROP CONSTRAINT "rfp_title_check";

ALTER TABLE "public"."rfq"
  DROP CONSTRAINT "rfq_created_by_fkey";

ALTER TABLE "public"."rfq"
  DROP CONSTRAINT "rfq_title_check";

ALTER TABLE "public"."safety_inspections"
  DROP CONSTRAINT "safety_inspections_company_id_fkey";

ALTER TABLE "public"."safety_inspections"
  DROP CONSTRAINT "safety_inspections_created_by_fkey";

ALTER TABLE "public"."safety_inspections"
  DROP CONSTRAINT "safety_inspections_project_id_fkey";

ALTER TABLE "public"."safety_logs"
  DROP CONSTRAINT "safety_logs_company_id_fkey";

ALTER TABLE "public"."safety_logs"
  DROP CONSTRAINT "safety_logs_created_by_fkey";

ALTER TABLE "public"."safety_logs"
  DROP CONSTRAINT "safety_logs_project_id_fkey";

ALTER TABLE "public"."sub_compliance"
  DROP CONSTRAINT "sub_compliance_company_id_fkey";

ALTER TABLE "public"."sub_compliance"
  DROP CONSTRAINT "sub_compliance_created_by_fkey";

ALTER TABLE "public"."submittals"
  DROP CONSTRAINT "submittals_created_by_fkey";

ALTER TABLE "public"."submittals"
  DROP CONSTRAINT "submittals_project_id_fkey";

ALTER TABLE "public"."submittals"
  DROP CONSTRAINT "submittals_title_check";

ALTER TABLE "public"."tailgate_logs"
  DROP CONSTRAINT "tailgate_logs_company_id_fkey";

ALTER TABLE "public"."tailgate_logs"
  DROP CONSTRAINT "tailgate_logs_created_by_fkey";

ALTER TABLE "public"."tailgate_logs"
  DROP CONSTRAINT "tailgate_logs_project_id_fkey";

ALTER TABLE "public"."tasks"
  DROP CONSTRAINT "tasks_created_by_fkey";

ALTER TABLE "public"."tasks"
  DROP CONSTRAINT "tasks_project_id_fkey";

ALTER TABLE "public"."tasks"
  DROP CONSTRAINT "tasks_title_check";

ALTER TABLE "public"."timecards"
  DROP CONSTRAINT "timecards_company_id_fkey";

ALTER TABLE "public"."timecards"
  DROP CONSTRAINT "timecards_created_by_fkey";

ALTER TABLE "public"."timecards"
  DROP CONSTRAINT "timecards_employee_id_fkey";

ALTER TABLE "public"."timecards"
  DROP CONSTRAINT "timecards_project_id_fkey";

ALTER TABLE "public"."timecards"
  DROP CONSTRAINT "timecards_title_check";

ALTER TABLE "public"."tool_crib"
  DROP CONSTRAINT "tool_crib_company_id_fkey";

ALTER TABLE "public"."tool_crib"
  DROP CONSTRAINT "tool_crib_created_by_fkey";

ALTER TABLE "public"."trial_emails"
  DROP CONSTRAINT "trial_emails_company_id_fkey";

ALTER TABLE "public"."vendors"
  DROP CONSTRAINT "vendors_created_by_fkey";

ALTER TABLE "public"."vendors"
  DROP CONSTRAINT "vendors_title_check";

ALTER TABLE "public"."warehouse_inventory"
  DROP CONSTRAINT "warehouse_inventory_company_id_fkey";

ALTER TABLE "public"."warehouse_inventory"
  DROP CONSTRAINT "warehouse_inventory_created_by_fkey";

ALTER TABLE "public"."warranty"
  DROP CONSTRAINT "warranty_created_by_fkey";

ALTER TABLE "public"."warranty"
  DROP CONSTRAINT "warranty_title_check";

DROP FUNCTION "public"."accept_invitation"(text, text);

DROP FUNCTION "public"."alert_bucket"(integer, integer[], boolean);

DROP FUNCTION "public"."alert_local_date"(timestamp WITH time zone, text);

DROP FUNCTION "public"."alert_message"(text, text, integer);

DROP FUNCTION "public"."apply_alert_rule"(text, uuid, date, uuid, boolean);

DROP FUNCTION "public"."automation_flip"(uuid, date, text, text, text);

DROP FUNCTION "public"."automation_housekeeping"(date);

DROP FUNCTION "public"."automation_status_flips"(uuid, date);

DROP FUNCTION "public"."change_order_money"(uuid[]);

DROP FUNCTION "public"."claim_digest_send"(uuid, uuid, date);

DROP FUNCTION "public"."company_is_active"(uuid);

DROP FUNCTION "public"."company_rates"();

DROP FUNCTION "public"."company_time_zone"(text);

DROP FUNCTION "public"."consume_ai_message"();

DROP FUNCTION "public"."create_draw_from_project"(uuid);

DROP FUNCTION "public"."create_invoice_from_draw"(uuid);

DROP FUNCTION "public"."create_invoice_from_project"(uuid);

DROP FUNCTION "public"."create_project_from_proposal"(uuid);

DROP FUNCTION "public"."create_proposal_from_estimate"(uuid);

DROP FUNCTION "public"."decide_timecards"(uuid[], text, text);

DROP FUNCTION "public"."estimate_defaults"();

DROP FUNCTION "public"."estimate_is_with_client"(uuid);

DROP FUNCTION "public"."estimate_items_changed"();

DROP FUNCTION "public"."estimate_lock_hint"(uuid, text);

DROP FUNCTION "public"."estimate_totals"(uuid, numeric, numeric, numeric);

DROP FUNCTION "public"."export_timecards"(date, date, boolean);

DROP FUNCTION "public"."guard_daily_log"();

DROP FUNCTION "public"."guard_employee_pay"();

DROP FUNCTION "public"."guard_estimate_total"();

DROP FUNCTION "public"."guard_invoice"();

DROP FUNCTION "public"."guard_invoice_send"();

DROP FUNCTION "public"."guard_job_costing_delete"();

DROP FUNCTION "public"."guard_project_contract"();

DROP FUNCTION "public"."guard_proposal"();

DROP FUNCTION "public"."guard_receivable"();

DROP FUNCTION "public"."guard_timecard"();

DROP FUNCTION "public"."invoice_tax"(jsonb, numeric);

DROP FUNCTION "public"."is_finite_number"(numeric);

DROP FUNCTION "public"."job_cost_rollup"(uuid);

DROP FUNCTION "public"."job_cost_status"(numeric, numeric, text);

DROP FUNCTION "public"."job_cost_touch_payable"();

DROP FUNCTION "public"."job_cost_touch_project"();

DROP FUNCTION "public"."job_photo_log_open"(text);

DROP FUNCTION "public"."next_company_number"(uuid, text, bigint);

DROP FUNCTION "public"."pending_invitations"();

DROP FUNCTION "public"."portal_notice"(text);

DROP FUNCTION "public"."price_invoice_lines"(uuid, uuid, uuid, jsonb);

DROP FUNCTION "public"."project_accepted_tax"(uuid, uuid);

DROP FUNCTION "public"."project_balance"(uuid);

DROP FUNCTION "public"."project_money"(uuid[]);

DROP FUNCTION "public"."recalc_job_cost"(uuid);

DROP FUNCTION "public"."recalc_job_costs"(uuid[]);

DROP FUNCTION "public"."receivable_age_status"(date);

DROP FUNCTION "public"."reconcile_job_costs"(uuid);

DROP FUNCTION "public"."release_digest_send"(uuid, uuid, date);

DROP FUNCTION "public"."remove_member"(uuid);

DROP FUNCTION "public"."reopen_safety_record"(text, uuid, text, text);

DROP FUNCTION "public"."revised_end_date"(date, numeric);

DROP FUNCTION "public"."role_rank"(text);

DROP FUNCTION "public"."run_company_automation"(uuid, date);

DROP FUNCTION "public"."safety_clean_text"(text);

DROP FUNCTION "public"."safety_photo_open"(text);

DROP FUNCTION "public"."safety_record_locked"(text, jsonb);

DROP FUNCTION "public"."safety_record_rules"(text);

DROP FUNCTION "public"."safety_slot_index"(jsonb, text);

DROP FUNCTION "public"."save_assembly"(uuid, text, text, jsonb);

DROP FUNCTION "public"."save_estimate_items"(uuid, jsonb, numeric);

DROP FUNCTION "public"."save_invoice"(uuid, jsonb, jsonb);

DROP FUNCTION "public"."seed_job_budget_from_estimate"(uuid);

DROP FUNCTION "public"."set_job_budget"(uuid, numeric, numeric, numeric, numeric);

DROP FUNCTION "public"."set_job_closed"(uuid, boolean);

DROP FUNCTION "public"."set_member_role"(uuid, text);

DROP FUNCTION "public"."sign_safety_record"(text, uuid, text, text, text);

DROP FUNCTION "public"."sync_estimate_proposals"();

DROP FUNCTION "public"."sync_invoice"();

DROP FUNCTION "public"."timecard_is_own"(uuid, uuid, uuid, uuid, text);

DROP FUNCTION "public"."timecard_login_email"(uuid, uuid);

DROP FUNCTION "public"."timecard_pay"(uuid[]);

DROP FUNCTION "public"."timecard_rate"(uuid, uuid, uuid, text);

DROP FUNCTION "public"."timecard_workers"();

DROP FUNCTION "public"."trim_blank"(text);

ALTER TABLE "public"."assemblies"
  ALTER COLUMN "category" DROP DEFAULT;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "description" DROP DEFAULT;

ALTER TABLE "public"."estimates"
  ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "company_id" DROP DEFAULT;

ALTER TABLE "public"."assemblies"
  DROP COLUMN "created_by";

ALTER TABLE "public"."assemblies"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."commissioning"
  DROP COLUMN "created_by";

ALTER TABLE "public"."commissioning"
  DROP COLUMN "equipment_tag";

ALTER TABLE "public"."commissioning"
  DROP COLUMN "project_id";

ALTER TABLE "public"."commissioning"
  DROP COLUMN "system_type";

ALTER TABLE "public"."commissioning"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."companies"
  DROP COLUMN "default_holdback_pct";

ALTER TABLE "public"."companies"
  DROP COLUMN "tax_number";

ALTER TABLE "public"."company_users"
  DROP COLUMN "email";

ALTER TABLE "public"."company_users"
  DROP COLUMN "full_name";

ALTER TABLE "public"."crm"
  DROP COLUMN "created_by";

ALTER TABLE "public"."crm"
  DROP COLUMN "project_site";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "created_by";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "crew_count";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "crew_lead";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "delays";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "hours";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "log_date";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "photos";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "project_id";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "safety_notes";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "signature";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "signed_at";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "signed_by";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "weather";

ALTER TABLE "public"."daily_logs"
  DROP COLUMN "work_done";

ALTER TABLE "public"."documents"
  DROP COLUMN "category";

ALTER TABLE "public"."documents"
  DROP COLUMN "created_by";

ALTER TABLE "public"."documents"
  DROP COLUMN "project_id";

ALTER TABLE "public"."documents"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."documents"
  DROP COLUMN "version";

ALTER TABLE "public"."drawings"
  DROP COLUMN "created_by";

ALTER TABLE "public"."drawings"
  DROP COLUMN "drawing_number";

ALTER TABLE "public"."drawings"
  DROP COLUMN "issued_date";

ALTER TABLE "public"."drawings"
  DROP COLUMN "project_id";

ALTER TABLE "public"."drawings"
  DROP COLUMN "revision";

ALTER TABLE "public"."drawings"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."employees"
  DROP COLUMN "created_by";

ALTER TABLE "public"."employees"
  DROP COLUMN "email";

ALTER TABLE "public"."employees"
  DROP COLUMN "hourly_cost";

ALTER TABLE "public"."employees"
  DROP COLUMN "phone";

ALTER TABLE "public"."employees"
  DROP COLUMN "ticket_expiry";

ALTER TABLE "public"."employees"
  DROP COLUMN "trade";

ALTER TABLE "public"."employees"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."equipment"
  DROP COLUMN "asset_tag";

ALTER TABLE "public"."equipment"
  DROP COLUMN "created_by";

ALTER TABLE "public"."equipment"
  DROP COLUMN "location";

ALTER TABLE "public"."equipment"
  DROP COLUMN "serial_number";

ALTER TABLE "public"."equipment"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."estimates"
  DROP COLUMN "client_address";

ALTER TABLE "public"."estimates"
  DROP COLUMN "created_by";

ALTER TABLE "public"."estimates"
  DROP COLUMN "labour_rate";

ALTER TABLE "public"."estimates"
  DROP COLUMN "markup_percentage";

ALTER TABLE "public"."estimates"
  DROP COLUMN "notes";

ALTER TABLE "public"."estimates"
  DROP COLUMN "project_id";

ALTER TABLE "public"."estimates"
  DROP COLUMN "tax_percentage";

ALTER TABLE "public"."estimates"
  DROP COLUMN "total_amount";

ALTER TABLE "public"."estimates"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."fleet"
  DROP COLUMN "created_by";

ALTER TABLE "public"."fleet"
  DROP COLUMN "mileage";

ALTER TABLE "public"."fleet"
  DROP COLUMN "next_service_date";

ALTER TABLE "public"."fleet"
  DROP COLUMN "next_service_km";

ALTER TABLE "public"."fleet"
  DROP COLUMN "plate";

ALTER TABLE "public"."fleet"
  DROP COLUMN "unit_number";

ALTER TABLE "public"."fleet"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."hiring"
  DROP COLUMN "created_by";

ALTER TABLE "public"."hiring"
  DROP COLUMN "email";

ALTER TABLE "public"."hiring"
  DROP COLUMN "phone";

ALTER TABLE "public"."hiring"
  DROP COLUMN "position";

ALTER TABLE "public"."hiring"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."inspections"
  DROP COLUMN "created_by";

ALTER TABLE "public"."inspections"
  DROP COLUMN "inspection_date";

ALTER TABLE "public"."inspections"
  DROP COLUMN "inspector";

ALTER TABLE "public"."inspections"
  DROP COLUMN "permit_number";

ALTER TABLE "public"."inspections"
  DROP COLUMN "project_id";

ALTER TABLE "public"."inspections"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."invoices"
  DROP COLUMN "amount";

ALTER TABLE "public"."invoices"
  DROP COLUMN "client_id";

ALTER TABLE "public"."invoices"
  DROP COLUMN "created_by";

ALTER TABLE "public"."invoices"
  DROP COLUMN "gst";

ALTER TABLE "public"."invoices"
  DROP COLUMN "holdback_amount";

ALTER TABLE "public"."invoices"
  DROP COLUMN "holdback_release_date";

ALTER TABLE "public"."invoices"
  DROP COLUMN "project_id";

ALTER TABLE "public"."invoices"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "actual_cost";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "actual_labour_hours";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "billed_amount";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "budget_labour_hours";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "budget";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "co_cost";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "co_labour_hours";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "co_revenue";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "committed";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "cost_used_pct";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "created_at";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "created_by";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "margin_pct";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "margin";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "notes";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "paid_amount";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "rolled_up_at";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "status";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "title";

ALTER TABLE "public"."job_costing"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."maintenance"
  DROP COLUMN "asset";

ALTER TABLE "public"."maintenance"
  DROP COLUMN "cost";

ALTER TABLE "public"."maintenance"
  DROP COLUMN "created_by";

ALTER TABLE "public"."maintenance"
  DROP COLUMN "due_date";

ALTER TABLE "public"."maintenance"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."payables"
  DROP COLUMN "amount";

ALTER TABLE "public"."payables"
  DROP COLUMN "created_by";

ALTER TABLE "public"."payables"
  DROP COLUMN "due_date";

ALTER TABLE "public"."payables"
  DROP COLUMN "project_id";

ALTER TABLE "public"."payables"
  DROP COLUMN "purchase_order_id";

ALTER TABLE "public"."payables"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."payables"
  DROP COLUMN "vendor";

ALTER TABLE "public"."projects"
  DROP COLUMN "approved_changes";

ALTER TABLE "public"."projects"
  DROP COLUMN "approved_days";

ALTER TABLE "public"."projects"
  DROP COLUMN "client_id";

ALTER TABLE "public"."projects"
  DROP COLUMN "created_by";

ALTER TABLE "public"."projects"
  DROP COLUMN "estimate_id";

ALTER TABLE "public"."projects"
  DROP COLUMN "revised_contract";

ALTER TABLE "public"."projects"
  DROP COLUMN "revised_end_date";

ALTER TABLE "public"."projects"
  DROP COLUMN "site";

ALTER TABLE "public"."projects"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."proposals"
  DROP COLUMN "created_by";

ALTER TABLE "public"."proposals"
  DROP COLUMN "estimate_id";

ALTER TABLE "public"."proposals"
  DROP COLUMN "notes";

ALTER TABLE "public"."proposals"
  DROP COLUMN "scope_of_work";

ALTER TABLE "public"."proposals"
  DROP COLUMN "total_amount";

ALTER TABLE "public"."proposals"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "amount";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "created_by";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "project_name";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "required_date";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "title";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."purchase_orders"
  DROP COLUMN "vendor";

ALTER TABLE "public"."receivables"
  DROP COLUMN "amount";

ALTER TABLE "public"."receivables"
  DROP COLUMN "client_name";

ALTER TABLE "public"."receivables"
  DROP COLUMN "created_by";

ALTER TABLE "public"."receivables"
  DROP COLUMN "due_date";

ALTER TABLE "public"."receivables"
  DROP COLUMN "invoice_id";

ALTER TABLE "public"."receivables"
  DROP COLUMN "project_id";

ALTER TABLE "public"."receivables"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."rfis"
  DROP COLUMN "assignee";

ALTER TABLE "public"."rfis"
  DROP COLUMN "created_by";

ALTER TABLE "public"."rfis"
  DROP COLUMN "due_date";

ALTER TABLE "public"."rfis"
  DROP COLUMN "project_id";

ALTER TABLE "public"."rfis"
  DROP COLUMN "rfi_number";

ALTER TABLE "public"."rfis"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."rfp"
  DROP COLUMN "closing_date";

ALTER TABLE "public"."rfp"
  DROP COLUMN "created_by";

ALTER TABLE "public"."rfp"
  DROP COLUMN "estimated_value";

ALTER TABLE "public"."rfp"
  DROP COLUMN "owner_name";

ALTER TABLE "public"."rfp"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."rfq"
  DROP COLUMN "created_by";

ALTER TABLE "public"."rfq"
  DROP COLUMN "deadline";

ALTER TABLE "public"."rfq"
  DROP COLUMN "quoted_amount";

ALTER TABLE "public"."rfq"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."rfq"
  DROP COLUMN "vendor";

ALTER TABLE "public"."submittals"
  DROP COLUMN "created_by";

ALTER TABLE "public"."submittals"
  DROP COLUMN "project_id";

ALTER TABLE "public"."submittals"
  DROP COLUMN "spec_section";

ALTER TABLE "public"."submittals"
  DROP COLUMN "submittal_number";

ALTER TABLE "public"."submittals"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."tasks"
  DROP COLUMN "assigned_to";

ALTER TABLE "public"."tasks"
  DROP COLUMN "created_by";

ALTER TABLE "public"."tasks"
  DROP COLUMN "project_id";

ALTER TABLE "public"."tasks"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."timecards"
  DROP COLUMN "approved_by_name";

ALTER TABLE "public"."timecards"
  DROP COLUMN "created_by";

ALTER TABLE "public"."timecards"
  DROP COLUMN "exported_at";

ALTER TABLE "public"."timecards"
  DROP COLUMN "labour_cost";

ALTER TABLE "public"."timecards"
  DROP COLUMN "reject_reason";

ALTER TABLE "public"."timecards"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."vendors"
  DROP COLUMN "contact_person";

ALTER TABLE "public"."vendors"
  DROP COLUMN "created_by";

ALTER TABLE "public"."vendors"
  DROP COLUMN "insurance_expiry";

ALTER TABLE "public"."vendors"
  DROP COLUMN "trade_category";

ALTER TABLE "public"."vendors"
  DROP COLUMN "updated_at";

ALTER TABLE "public"."vendors"
  DROP COLUMN "wcb_clearance_expiry";

ALTER TABLE "public"."warranty"
  DROP COLUMN "created_by";

ALTER TABLE "public"."warranty"
  DROP COLUMN "equipment_tag";

ALTER TABLE "public"."warranty"
  DROP COLUMN "expiry_date";

ALTER TABLE "public"."warranty"
  DROP COLUMN "updated_at";

DROP TABLE "public"."ai_usage";

DROP TABLE "public"."assembly_lines";

DROP TABLE "public"."automation_events";

DROP TABLE "public"."automation_runs";

DROP TABLE "public"."cable_testing";

DROP TABLE "public"."change_orders";

DROP FUNCTION "public"."guard_change_order"();

DROP FUNCTION "public"."rollup_change_order"();

DROP TABLE "public"."company_counters";

DROP TABLE "public"."crew_schedule";

DROP TABLE "public"."defect_liability";

DROP TABLE "public"."digest_sends";

DROP TABLE "public"."email_unsubscribes";

DROP TABLE "public"."equipment_rentals";

DROP TABLE "public"."field_logs";

DROP TABLE "public"."invitations";

DROP TABLE "public"."job_cost_entries";

DROP FUNCTION "public"."guard_job_cost_entry"();

DROP FUNCTION "public"."job_cost_touch"();

DROP TABLE "public"."loto_permits";

DROP TABLE "public"."non_conformance";

DROP TABLE "public"."progress_billing";

DROP FUNCTION "public"."guard_progress_billing"();

DROP TABLE "public"."punch_list";

DROP TABLE "public"."quality_control";

DROP TABLE "public"."safety_inspections";

DROP TABLE "public"."safety_logs";

DROP TABLE "public"."sub_compliance";

DROP TABLE "public"."tailgate_logs";

DROP FUNCTION "public"."guard_record_links"();

DROP FUNCTION "public"."guard_safety_record"();

DROP FUNCTION "public"."safety_clear_deleted_creator"();

DROP TABLE "public"."tool_crib";

DROP TABLE "public"."trial_emails";

DROP TABLE "public"."warehouse_inventory";

DROP FUNCTION "public"."alerts_on_record_change"();

DROP FUNCTION "public"."pin_company_id"();

DROP FUNCTION "public"."refuse_infinite_dates"();

DROP FUNCTION "public"."warehouse_stock_status"();

ALTER TABLE "public"."estimates"
  ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY;

CREATE TABLE "public"."ai_generate_proposal" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "ai_generate_proposal_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."ai_generate_proposal"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."assembly_items" (
  "id"             uuid          NOT NULL DEFAULT gen_random_uuid(),
  "assembly_id"    uuid          NOT NULL,
  "position"       integer       NOT NULL DEFAULT 0,
  "item_type"      text          NOT NULL DEFAULT 'material'::text,
  "material_id"    uuid,
  "description"    text,
  "unit"           text,
  "qty_per_unit"   numeric(12,4) NOT NULL DEFAULT 0,
  "waste_pct"      numeric(6,2)  NOT NULL DEFAULT 0,
  "unit_cost"      numeric(12,4),
  "hours_per_unit" numeric(10,4) NOT NULL DEFAULT 0,
  CONSTRAINT "assembly_items_item_type_check" CHECK ((item_type = ANY (ARRAY['material'::text, 'labour'::text]))),
  CONSTRAINT "assembly_items_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."assembly_items"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."asset-tracking" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "asset-tracking_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."asset-tracking"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."cable-testing" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "cable-testing_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."cable-testing"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."change-orders" (
  "id"                 uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "name"               text,
  "title"              text,
  "status"             text                     DEFAULT 'Draft'::text,
  "description"        text,
  "notes"              text,
  "co_number"          integer,
  "project"            text,
  "client_name"        text,
  "estimate_id"        bigint,
  "reason"             text,
  "scope"              text,
  "material_cost"      numeric                  DEFAULT 0,
  "labour_hours"       numeric                  DEFAULT 0,
  "labour_rate"        numeric                  DEFAULT 0,
  "markup_pct"         numeric                  DEFAULT 0,
  "tax_pct"            numeric                  DEFAULT 0,
  "price"              numeric                  DEFAULT 0,
  "tax"                numeric                  DEFAULT 0,
  "total"              numeric                  DEFAULT 0,
  "approved_by"        text,
  "approval_signature" text,
  "approved_at"        timestamp with time zone,
  "invoice_id"         uuid,
  CONSTRAINT "change-orders_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."change-orders"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."crew-schedule" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "crew-schedule_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."crew-schedule"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."customers" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"         text                     NOT NULL,
  "contact_name" text,
  "email"        text,
  "phone"        text,
  "address"      text,
  "notes"        text,
  "created_at"   timestamp with time zone DEFAULT now(),
  CONSTRAINT "customers_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."customers"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."daily-logs" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "name"         text,
  "title"        text,
  "status"       text                     DEFAULT 'Active'::text,
  "description"  text,
  "notes"        text,
  "log_date"     date                     DEFAULT CURRENT_DATE,
  "project"      text,
  "crew"         text,
  "crew_count"   integer                  DEFAULT 0,
  "hours"        numeric                  DEFAULT 0,
  "weather"      text,
  "work_done"    text,
  "delays"       text,
  "safety_notes" text,
  "photos"       jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "signed_by"    text,
  "signature"    text,
  "signed_at"    timestamp with time zone,
  CONSTRAINT "daily-logs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."daily-logs"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."defect-liability" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "defect-liability_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."defect-liability"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."doc_counters" (
  "company_id" uuid    NOT NULL,
  "kind"       text    NOT NULL,
  "last_value" integer NOT NULL DEFAULT 0,
  CONSTRAINT "doc_counters_pkey" PRIMARY KEY (company_id, kind)
);

ALTER TABLE "public"."doc_counters"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."equipment-rentals" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "equipment-rentals_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."equipment-rentals"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."estimate_headers" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "customer_id"     uuid,
  "estimate_number" text,
  "status"          text                     DEFAULT 'draft'::text,
  "created_at"      timestamp with time zone DEFAULT now(),
  "title"           text,
  "scope"           text,
  "tax_pct"         numeric(6,3)             NOT NULL DEFAULT 0,
  "labour_factor"   numeric(5,3)             NOT NULL DEFAULT 1,
  "contingency_pct" numeric(6,3)             NOT NULL DEFAULT 0,
  "overhead_pct"    numeric(6,3)             NOT NULL DEFAULT 0,
  "inclusions"      text,
  "exclusions"      text,
  "tax2_pct"        numeric(6,3)             NOT NULL DEFAULT 0,
  "approval_status" text                     NOT NULL DEFAULT 'not_required'::text,
  "approval_note"   text,
  "approved_by"     uuid,
  CONSTRAINT "chk_labour_factor" CHECK (((labour_factor >= 0.5) AND (labour_factor <= (3)::numeric))),
  CONSTRAINT "estimate_headers_pkey" PRIMARY KEY (id),
  "created_by"      uuid                     DEFAULT auth.uid()
);

ALTER TABLE "public"."estimate_headers"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."estimate_lines" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "company_id"   uuid,
  "estimate_id"  uuid,
  "description"  text,
  "created_at"   timestamp with time zone DEFAULT now(),
  "position"     integer                  DEFAULT 0,
  "item_type"    text                     DEFAULT 'material'::text,
  "unit"         text                     DEFAULT 'ea'::text,
  "quantity"     numeric                  DEFAULT 1,
  "unit_cost"    numeric                  DEFAULT 0,
  "markup"       numeric                  DEFAULT 0,
  "total"        numeric                  DEFAULT 0,
  "group_label"  text,
  "assembly_id"  uuid,
  "material_id"  uuid,
  "labour_hours" numeric,
  "is_optional"  boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "estimate_lines_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."estimate_lines"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."estimate_template_lines" (
  "id"           uuid    NOT NULL DEFAULT gen_random_uuid(),
  "company_id"   uuid    NOT NULL,
  "template_id"  uuid    NOT NULL,
  "position"     integer DEFAULT 0,
  "item_type"    text    NOT NULL,
  "description"  text,
  "unit"         text,
  "quantity"     numeric,
  "unit_cost"    numeric,
  "markup"       numeric,
  "group_label"  text,
  "assembly_id"  uuid,
  "material_id"  uuid,
  "labour_hours" numeric,
  "is_optional"  boolean DEFAULT false,
  CONSTRAINT "estimate_template_lines_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."estimate_template_lines"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."estimate_templates" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"            text                     NOT NULL,
  "description"     text,
  "labour_factor"   numeric(5,3)             NOT NULL DEFAULT 1,
  "contingency_pct" numeric(6,3)             DEFAULT 0,
  "overhead_pct"    numeric(6,3)             DEFAULT 0,
  "tax_pct"         numeric(6,3)             DEFAULT 0,
  "tax2_pct"        numeric(6,3)             DEFAULT 0,
  "inclusions"      text,
  "exclusions"      text,
  "created_at"      timestamp with time zone DEFAULT now(),
  CONSTRAINT "estimate_templates_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."estimate_templates"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."field-logs" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "field-logs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."field-logs"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."inventory" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "inventory_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."inventory"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."job-costing" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  "project"     text,
  "category"    text,
  "vendor"      text,
  "amount"      numeric                  DEFAULT 0,
  "cost_date"   date                     DEFAULT CURRENT_DATE,
  CONSTRAINT "job-costing_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."job-costing"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."labour_rates" (
  "id"             uuid          NOT NULL DEFAULT gen_random_uuid(),
  "classification" text,
  "hourly_rate"    numeric(12,2) NOT NULL DEFAULT 0,
  "burden_rate"    numeric(12,2) DEFAULT 0,
  CONSTRAINT "labour_rates_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."labour_rates"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."loto-permits" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  "project"     text,
  "record_date" date                     DEFAULT CURRENT_DATE,
  "data"        jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "signatures"  jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "photos"      jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT "loto-permits_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."loto-permits"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."material_catalog" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "description"     text,
  "created_at"      timestamp with time zone DEFAULT now(),
  "sku"             text,
  "category"        text,
  "unit"            text                     DEFAULT 'ea'::text,
  "unit_cost"       numeric(12,4)            DEFAULT 0,
  "supplier"        text,
  "updated_at"      timestamp with time zone DEFAULT now(),
  "previous_cost"   numeric(12,4),
  "cost_changed_at" timestamp with time zone,
  CONSTRAINT "material_catalog_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."material_catalog"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."non-conformance" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "non-conformance_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."non-conformance"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."organizations" (
  "id"         uuid                     NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "name"       character varying(255)   NOT NULL,
  "created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organizations_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."organizations"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."progress-billing" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "progress-billing_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."progress-billing"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."project_change_orders" (
  "id"                   uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "project_id"           uuid                     NOT NULL,
  "co_number"            text                     NOT NULL,
  "title"                text                     NOT NULL,
  "description"          text,
  "labour_cost"          numeric(14,2)            NOT NULL DEFAULT 0,
  "labour_hours"         numeric(10,2)            NOT NULL DEFAULT 0,
  "material_cost"        numeric(14,2)            NOT NULL DEFAULT 0,
  "other_cost"           numeric(14,2)            NOT NULL DEFAULT 0,
  "price"                numeric(14,2)            NOT NULL DEFAULT 0,
  "status"               text                     NOT NULL DEFAULT 'draft'::text,
  "customer_approved_by" text,
  "approved_at"          timestamp with time zone,
  "created_at"           timestamp with time zone DEFAULT now(),
  CONSTRAINT "project_change_orders_pkey" PRIMARY KEY (id),
  CONSTRAINT "project_change_orders_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'approved'::text, 'rejected'::text])))
);

ALTER TABLE "public"."project_change_orders"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."project_expenses" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "project_id"  uuid                     NOT NULL,
  "category"    text                     NOT NULL DEFAULT 'material'::text,
  "description" text                     NOT NULL,
  "vendor"      text,
  "amount"      numeric(14,2)            NOT NULL,
  "incurred_on" date                     NOT NULL DEFAULT CURRENT_DATE,
  "created_at"  timestamp with time zone DEFAULT now(),
  CONSTRAINT "project_expenses_amount_check" CHECK ((amount >= (0)::numeric)),
  CONSTRAINT "project_expenses_category_check" CHECK ((category = ANY (ARRAY['material'::text, 'equipment'::text, 'subcontract'::text, 'other'::text]))),
  CONSTRAINT "project_expenses_pkey" PRIMARY KEY (id),
  "created_by"  uuid                     DEFAULT auth.uid()
);

ALTER TABLE "public"."project_expenses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."proposal_headers" (
  "id"                        uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "estimate_id"               uuid,
  "proposal_number"           text,
  "status"                    text                     DEFAULT 'pending'::text,
  "created_at"                timestamp with time zone DEFAULT now(),
  "customer_id"               uuid,
  "title"                     text,
  "scope"                     text,
  "terms"                     text,
  "subtotal"                  numeric(14,2)            DEFAULT 0,
  "tax"                       numeric(14,2)            DEFAULT 0,
  "total"                     numeric(14,2)            DEFAULT 0,
  "valid_until"               date,
  "sent_at"                   timestamp with time zone,
  "decided_at"                timestamp with time zone,
  "inclusions"                text,
  "exclusions"                text,
  "tax_pct"                   numeric(6,3)             NOT NULL DEFAULT 0,
  "tax2_pct"                  numeric(6,3)             NOT NULL DEFAULT 0,
  "contingency_pct"           numeric(6,3)             NOT NULL DEFAULT 0,
  "overhead_pct"              numeric(6,3)             NOT NULL DEFAULT 0,
  "outcome_reason"            text,
  "outcome_notes"             text,
  "deposit_percentage"        numeric                  DEFAULT 30.0,
  "deposit_paid"              boolean                  DEFAULT false,
  "deposit_stripe_session_id" text,
  CONSTRAINT "proposal_headers_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."proposal_headers"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."proposal_lines" (
  "id"          uuid    NOT NULL DEFAULT gen_random_uuid(),
  "company_id"  uuid    NOT NULL,
  "proposal_id" uuid    NOT NULL,
  "position"    integer NOT NULL DEFAULT 0,
  "item_type"   text    NOT NULL,
  "description" text,
  "unit"        text,
  "quantity"    numeric NOT NULL,
  "unit_cost"   numeric NOT NULL,
  "markup"      numeric NOT NULL DEFAULT 0,
  "total"       numeric NOT NULL,
  "group_label" text,
  "is_optional" boolean NOT NULL DEFAULT false,
  "selected"    boolean NOT NULL DEFAULT false,
  "is_adder"    boolean NOT NULL DEFAULT false,
  "material_id" uuid,
  CONSTRAINT "proposal_lines_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."proposal_lines"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."proposal_signatures" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "company_id"       uuid                     NOT NULL,
  "proposal_id"      uuid                     NOT NULL,
  "signer_name"      text                     NOT NULL,
  "signer_user_id"   uuid,
  "ip"               text,
  "user_agent"       text,
  "signed_at"        timestamp with time zone NOT NULL DEFAULT now(),
  "total_at_signing" numeric(14,2)            NOT NULL,
  "document_hash"    text                     NOT NULL,
  CONSTRAINT "proposal_signatures_pkey" PRIMARY KEY (id),
  CONSTRAINT "proposal_signatures_proposal_id_key" UNIQUE (proposal_id)
);

ALTER TABLE "public"."proposal_signatures"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."punch-list" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "name"          text,
  "title"         text,
  "status"        text                     DEFAULT 'Active'::text,
  "description"   text,
  "notes"         text,
  "itemTitle"     text,
  "projectName"   text,
  "assignedTrade" text,
  "priority"      text,
  "location"      text,
  "dueDate"       date,
  CONSTRAINT "punch-list_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."punch-list"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."purchase-orders" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "purchase-orders_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."purchase-orders"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."purchase_order_lines" (
  "id"          uuid    NOT NULL DEFAULT gen_random_uuid(),
  "company_id"  uuid    NOT NULL,
  "po_id"       uuid    NOT NULL,
  "material_id" uuid,
  "description" text    NOT NULL,
  "unit"        text,
  "quantity"    numeric NOT NULL,
  "unit_cost"   numeric NOT NULL DEFAULT 0,
  CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."purchase_order_lines"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."purchasing" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "purchasing_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."purchasing"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."quality-control" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "quality-control_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."quality-control"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."rfi" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "rfi_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."rfi"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."safety-logs" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  "project"     text,
  "record_date" date                     DEFAULT CURRENT_DATE,
  "data"        jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "signatures"  jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "photos"      jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT "safety-logs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."safety-logs"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."site-vault" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "site-vault_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."site-vault"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."sub-compliance" (
  "id"                     uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"             timestamp with time zone NOT NULL DEFAULT now(),
  "name"                   text,
  "title"                  text,
  "status"                 text                     DEFAULT 'Active'::text,
  "description"            text,
  "notes"                  text,
  "companyName"            text,
  "tradeType"              text,
  "wcbAccountNumber"       text,
  "generalLiabilityExpiry" date,
  "safetyCertVerified"     boolean,
  "contactPerson"          text,
  CONSTRAINT "sub-compliance_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."sub-compliance"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."sub_quotes" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "estimate_id" uuid                     NOT NULL,
  "trade"       text                     NOT NULL,
  "vendor"      text                     NOT NULL,
  "description" text,
  "amount"      numeric(14,2)            NOT NULL,
  "valid_until" date,
  "status"      text                     NOT NULL DEFAULT 'received'::text,
  "notes"       text,
  "created_at"  timestamp with time zone DEFAULT now(),
  CONSTRAINT "sub_quotes_amount_check" CHECK ((amount >= (0)::numeric)),
  CONSTRAINT "sub_quotes_pkey" PRIMARY KEY (id),
  CONSTRAINT "sub_quotes_status_check" CHECK ((status = ANY (ARRAY['received'::text, 'selected'::text, 'rejected'::text])))
);

ALTER TABLE "public"."sub_quotes"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."tailgate-logs" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  "project"     text,
  "record_date" date                     DEFAULT CURRENT_DATE,
  "data"        jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "signatures"  jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "photos"      jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT "tailgate-logs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."tailgate-logs"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."takeoff_items" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "sheet_id"    uuid                     NOT NULL,
  "kind"        text                     NOT NULL,
  "label"       text,
  "assembly_id" uuid,
  "points"      jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "quantity"    numeric(14,3)            NOT NULL DEFAULT 0,
  "created_at"  timestamp with time zone DEFAULT now(),
  CONSTRAINT "takeoff_items_kind_check" CHECK ((kind = ANY (ARRAY['count'::text, 'length'::text, 'area'::text]))),
  CONSTRAINT "takeoff_items_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."takeoff_items"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."takeoff_sheets" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "estimate_id"       uuid                     NOT NULL,
  "name"              text                     NOT NULL,
  "file_path"         text                     NOT NULL,
  "file_type"         text                     NOT NULL,
  "page_no"           integer                  NOT NULL DEFAULT 1,
  "scale_px_per_unit" numeric(14,6),
  "unit"              text                     NOT NULL DEFAULT 'ft'::text,
  "created_at"        timestamp with time zone DEFAULT now(),
  CONSTRAINT "takeoff_sheets_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."takeoff_sheets"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."tool-crib" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "tool-crib_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."tool-crib"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."vehicles" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "vehicles_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."vehicles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."warehouse-inventory" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "name"        text,
  "title"       text,
  "status"      text                     DEFAULT 'Active'::text,
  "description" text,
  "notes"       text,
  CONSTRAINT "warehouse-inventory_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."warehouse-inventory"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."zz_data_api_probe" (
  "id"     integer NOT NULL,
  "marker" text    NOT NULL,
  CONSTRAINT "zz_data_api_probe_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."zz_data_api_probe"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."assemblies"
  ADD COLUMN "unit_label" text NOT NULL DEFAULT 'each'::text;

ALTER TABLE "public"."assemblies"
  ADD COLUMN "notes" text;

ALTER TABLE "public"."assemblies"
  ADD COLUMN "takeoff_divisor" numeric(12,4) NOT NULL DEFAULT 1;

ALTER TABLE "public"."commissioning"
  ADD COLUMN "name" text;

ALTER TABLE "public"."commissioning"
  ADD COLUMN "description" text;

ALTER TABLE "public"."companies"
  ADD COLUMN "company_name" text;

ALTER TABLE "public"."companies"
  ADD COLUMN "subscription_plan" text DEFAULT 'free'::text;

ALTER TABLE "public"."companies"
  ADD COLUMN "active" boolean DEFAULT true;

ALTER TABLE "public"."companies"
  ADD COLUMN "overtime_after_hours" numeric(4,2) NOT NULL DEFAULT 8;

ALTER TABLE "public"."companies"
  ADD COLUMN "default_material_markup" numeric(6,2) NOT NULL DEFAULT 15;

ALTER TABLE "public"."companies"
  ADD COLUMN "default_labour_markup" numeric(6,2) NOT NULL DEFAULT 25;

ALTER TABLE "public"."companies"
  ADD COLUMN "target_margin_pct" numeric(5,2) NOT NULL DEFAULT 20;

ALTER TABLE "public"."companies"
  ADD COLUMN "licence_no" text;

ALTER TABLE "public"."companies"
  ADD COLUMN "approval_threshold" numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE "public"."companies"
  ADD COLUMN "approval_below_margin" boolean NOT NULL DEFAULT false;

ALTER TABLE "public"."companies"
  ADD COLUMN "main_contact" text;

ALTER TABLE "public"."companies"
  ADD COLUMN "sales_tax" numeric;

ALTER TABLE "public"."companies"
  ADD COLUMN "labour_rate" numeric;

ALTER TABLE "public"."companies"
  ADD COLUMN "proposal_terms" text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "id" uuid NOT NULL DEFAULT gen_random_uuid();

ALTER TABLE "public"."company_users"
  ADD COLUMN "name" text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "title" text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "status" text DEFAULT 'Active'::text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "description" text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "notes" text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "labour_classification" text;

ALTER TABLE "public"."company_users"
  ADD COLUMN "customer_id" uuid;

ALTER TABLE "public"."crm"
  ADD COLUMN "name" text;

ALTER TABLE "public"."crm"
  ADD COLUMN "description" text;

ALTER TABLE "public"."crm"
  ADD COLUMN "clientName" text;

ALTER TABLE "public"."crm"
  ADD COLUMN "contactPerson" text;

ALTER TABLE "public"."crm"
  ADD COLUMN "projectSite" text;

ALTER TABLE "public"."daily_logs"
  ADD COLUMN "name" text;

ALTER TABLE "public"."daily_logs"
  ADD COLUMN "description" text;

ALTER TABLE "public"."documents"
  ADD COLUMN "name" text;

ALTER TABLE "public"."documents"
  ADD COLUMN "description" text;

ALTER TABLE "public"."drawings"
  ADD COLUMN "name" text;

ALTER TABLE "public"."drawings"
  ADD COLUMN "description" text;

ALTER TABLE "public"."employees"
  ADD COLUMN "name" text;

ALTER TABLE "public"."employees"
  ADD COLUMN "description" text;

ALTER TABLE "public"."equipment"
  ADD COLUMN "name" text;

ALTER TABLE "public"."equipment"
  ADD COLUMN "description" text;

ALTER TABLE "public"."estimate_items"
  ADD COLUMN "created_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TABLE "public"."estimates"
  ADD COLUMN "conduit_spec" text;

ALTER TABLE "public"."estimates"
  ADD COLUMN "conduit_length" numeric;

ALTER TABLE "public"."estimates"
  ADD COLUMN "wire_gauge" text;

ALTER TABLE "public"."estimates"
  ADD COLUMN "wire_count" integer;

ALTER TABLE "public"."estimates"
  ADD COLUMN "total_material_cost" numeric;

ALTER TABLE "public"."estimates"
  ADD COLUMN "estimated_labor_hours" numeric;

ALTER TABLE "public"."estimates"
  ADD COLUMN "job_number" text;

ALTER TABLE "public"."estimates"
  ADD COLUMN "estimated_labor_cost" numeric;

ALTER TABLE "public"."estimates"
  ADD COLUMN "total_bid" numeric;

ALTER TABLE "public"."estimates"
  ADD COLUMN "risk_notes" text;

ALTER TABLE "public"."estimates"
  ADD COLUMN "projectName" text;

ALTER TABLE "public"."estimates"
  ADD COLUMN "clientName" text;

ALTER TABLE "public"."estimates"
  ADD COLUMN "markupPercentage" numeric;

ALTER TABLE "public"."estimates"
  ADD COLUMN "labourRate" numeric DEFAULT 0;

ALTER TABLE "public"."estimates"
  ADD COLUMN "taxPercentage" numeric DEFAULT 5;

ALTER TABLE "public"."estimates"
  ADD COLUMN "clientAddress" text;

ALTER TABLE "public"."fleet"
  ADD COLUMN "name" text;

ALTER TABLE "public"."fleet"
  ADD COLUMN "description" text;

ALTER TABLE "public"."hiring"
  ADD COLUMN "name" text;

ALTER TABLE "public"."hiring"
  ADD COLUMN "description" text;

ALTER TABLE "public"."inspections"
  ADD COLUMN "name" text;

ALTER TABLE "public"."inspections"
  ADD COLUMN "description" text;

ALTER TABLE "public"."invoices"
  ADD COLUMN "name" text;

ALTER TABLE "public"."invoices"
  ADD COLUMN "description" text;

ALTER TABLE "public"."invoices"
  ADD COLUMN "project" text;

ALTER TABLE "public"."invoices"
  ADD COLUMN "subtotal" numeric DEFAULT 0;

ALTER TABLE "public"."invoices"
  ADD COLUMN "tax" numeric DEFAULT 0;

ALTER TABLE "public"."invoices"
  ADD COLUMN "holdback" numeric DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ADD COLUMN "budget_hours" numeric DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ADD COLUMN "actual_hours" numeric DEFAULT 0;

ALTER TABLE "public"."maintenance"
  ADD COLUMN "name" text;

ALTER TABLE "public"."maintenance"
  ADD COLUMN "description" text;

ALTER TABLE "public"."payables"
  ADD COLUMN "name" text;

ALTER TABLE "public"."payables"
  ADD COLUMN "description" text;

ALTER TABLE "public"."projects"
  ADD COLUMN "organization_id" uuid;

ALTER TABLE "public"."projects"
  ADD COLUMN "name" character varying(255);

ALTER TABLE "public"."projects"
  ADD COLUMN "description" text;

ALTER TABLE "public"."projects"
  ADD COLUMN "customer_id" uuid;

ALTER TABLE "public"."projects"
  ADD COLUMN "project_number" text;

ALTER TABLE "public"."projects"
  ADD COLUMN "project_name" text;

ALTER TABLE "public"."proposals"
  ADD COLUMN "project_name" character varying(255) NOT NULL;

ALTER TABLE "public"."proposals"
  ADD COLUMN "amount" numeric(12,2) NOT NULL;

ALTER TABLE "public"."proposals"
  ADD COLUMN "scope_details" text;

ALTER TABLE "public"."proposals"
  ADD COLUMN "proposalTitle" text;

ALTER TABLE "public"."proposals"
  ADD COLUMN "clientName" text;

ALTER TABLE "public"."proposals"
  ADD COLUMN "totalAmount" numeric;

ALTER TABLE "public"."proposals"
  ADD COLUMN "scopeOfWork" text;

ALTER TABLE "public"."proposals"
  ADD COLUMN "clientSignature" text;

ALTER TABLE "public"."purchase_orders"
  ADD COLUMN "po_number" text NOT NULL;

ALTER TABLE "public"."purchase_orders"
  ADD COLUMN "supplier" text NOT NULL;

ALTER TABLE "public"."purchase_orders"
  ADD COLUMN "received_at" timestamp WITH time zone;

ALTER TABLE "public"."receivables"
  ADD COLUMN "name" text;

ALTER TABLE "public"."receivables"
  ADD COLUMN "description" text;

ALTER TABLE "public"."rfis"
  ADD COLUMN "name" text;

ALTER TABLE "public"."rfis"
  ADD COLUMN "description" text;

ALTER TABLE "public"."rfp"
  ADD COLUMN "name" text;

ALTER TABLE "public"."rfp"
  ADD COLUMN "description" text;

ALTER TABLE "public"."rfq"
  ADD COLUMN "name" text;

ALTER TABLE "public"."rfq"
  ADD COLUMN "description" text;

ALTER TABLE "public"."stripe_events"
  ADD COLUMN "data" jsonb DEFAULT '{}'::jsonb;

ALTER TABLE "public"."submittals"
  ADD COLUMN "name" text;

ALTER TABLE "public"."submittals"
  ADD COLUMN "description" text;

ALTER TABLE "public"."tasks"
  ADD COLUMN "name" text;

ALTER TABLE "public"."tasks"
  ADD COLUMN "description" text;

ALTER TABLE "public"."timecards"
  ADD COLUMN "name" text;

ALTER TABLE "public"."timecards"
  ADD COLUMN "description" text;

ALTER TABLE "public"."timecards"
  ADD COLUMN "user_id" uuid;

ALTER TABLE "public"."timecards"
  ADD COLUMN "clock_in" timestamp WITH time zone;

ALTER TABLE "public"."timecards"
  ADD COLUMN "clock_out" timestamp WITH time zone;

ALTER TABLE "public"."timecards"
  ADD COLUMN "total_cost" numeric(14,2) DEFAULT 0;

ALTER TABLE "public"."timecards"
  ADD COLUMN "project" text;

ALTER TABLE "public"."timecards"
  ADD COLUMN "task" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "name" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "description" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "vendorName" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "tradeCategory" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "contactPerson" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "wcbStatus" text;

ALTER TABLE "public"."vendors"
  ADD COLUMN "insuranceExpiry" date;

ALTER TABLE "public"."warranty"
  ADD COLUMN "name" text;

ALTER TABLE "public"."warranty"
  ADD COLUMN "description" text;

ALTER TABLE "public"."assemblies"
  ALTER COLUMN "category" DROP NOT NULL;

ALTER TABLE "public"."assemblies"
  ALTER COLUMN "created_at" DROP NOT NULL;

ALTER TABLE "public"."commissioning"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."commissioning"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."commissioning"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "created_at" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_labour_rate" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_labour_rate" DROP DEFAULT;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_labour_rate" TYPE numeric USING "default_labour_rate"::numeric;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_labour_rate" SET DEFAULT 0;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_markup" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_markup" DROP DEFAULT;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_markup" TYPE numeric USING "default_markup"::numeric;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_markup" SET DEFAULT 15;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_tax" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_tax" DROP DEFAULT;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_tax" TYPE numeric USING "default_tax"::numeric;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_tax" SET DEFAULT 5;

ALTER TABLE "public"."companies"
  ALTER COLUMN "overtime_multiplier" DROP DEFAULT;

ALTER TABLE "public"."companies"
  ALTER COLUMN "overtime_multiplier" TYPE numeric(4,2) USING "overtime_multiplier"::numeric(4,2);

ALTER TABLE "public"."companies"
  ALTER COLUMN "overtime_multiplier" SET DEFAULT 1.5;

ALTER TABLE "public"."companies"
  ALTER COLUMN "province" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "subscription_status" DROP NOT NULL;

ALTER TABLE "public"."companies"
  ALTER COLUMN "trial_ends_at" DROP NOT NULL;

ALTER TABLE "public"."company_users"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."company_users"
  ALTER COLUMN "role" DROP NOT NULL;

ALTER TABLE "public"."company_users"
  ALTER COLUMN "user_id" DROP NOT NULL;

ALTER TABLE "public"."crm"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."crm"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."crm"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."daily_logs"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."daily_logs"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."daily_logs"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."documents"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."documents"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."documents"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."drawings"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."drawings"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."drawings"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."employees"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."employees"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."employees"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."equipment"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."equipment"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."equipment"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "description" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "estimate_id" DROP DEFAULT;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "estimate_id" TYPE bigint USING "estimate_id"::bigint;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "labour_hours_per_unit" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "labour_hours_per_unit" DROP DEFAULT;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "labour_hours_per_unit" TYPE numeric USING "labour_hours_per_unit"::numeric;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "labour_hours_per_unit" SET DEFAULT 0;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "material_unit_cost" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "material_unit_cost" DROP DEFAULT;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "material_unit_cost" TYPE numeric USING "material_unit_cost"::numeric;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "material_unit_cost" SET DEFAULT 0;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "quantity" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "quantity" DROP DEFAULT;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "quantity" TYPE numeric USING "quantity"::numeric;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "quantity" SET DEFAULT 1;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "sort" DROP NOT NULL;

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "unit" DROP NOT NULL;

ALTER TABLE "public"."estimates"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."estimates"
  ALTER COLUMN "id" TYPE bigint USING "id"::bigint;

ALTER TABLE "public"."estimates"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."estimates"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."fleet"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."fleet"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."fleet"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."hiring"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."hiring"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."hiring"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."inspections"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."inspections"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."inspections"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "invoice_number" DROP DEFAULT;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "invoice_number" TYPE integer USING "invoice_number"::integer;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "paid_at" DROP DEFAULT;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "paid_at" TYPE timestamp WITH time zone USING "paid_at"::timestamp WITH time zone;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "total" DROP DEFAULT;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "total" TYPE numeric USING "total"::numeric;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "total" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_labour" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_labour" TYPE numeric USING "actual_labour"::numeric;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_labour" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_material" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_material" TYPE numeric USING "actual_material"::numeric;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_material" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_other" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_other" TYPE numeric USING "actual_other"::numeric;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_other" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_labour" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_labour" TYPE numeric USING "budget_labour"::numeric;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_labour" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_material" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_material" TYPE numeric USING "budget_material"::numeric;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_material" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_other" DROP DEFAULT;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_other" TYPE numeric USING "budget_other"::numeric;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_other" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."leads"
  ALTER COLUMN "company" DROP NOT NULL;

ALTER TABLE "public"."leads"
  ALTER COLUMN "email" DROP NOT NULL;

ALTER TABLE "public"."leads"
  ALTER COLUMN "name" DROP NOT NULL;

ALTER TABLE "public"."maintenance"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."maintenance"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."maintenance"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."payables"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."payables"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."payables"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."projects"
  ALTER COLUMN "client_name" DROP DEFAULT;

ALTER TABLE "public"."projects"
  ALTER COLUMN "client_name" TYPE character varying(255) USING "client_name"::character varying(255);

ALTER TABLE "public"."projects"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."projects"
  ALTER COLUMN "contract_value" SET NOT NULL;

ALTER TABLE "public"."projects"
  ALTER COLUMN "created_at" DROP NOT NULL;

ALTER TABLE "public"."projects"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."projects"
  ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "public"."projects"
  ALTER COLUMN "status" TYPE character varying(50) USING "status"::character varying(50);

ALTER TABLE "public"."projects"
  ALTER COLUMN "status" SET DEFAULT 'active'::character varying;

ALTER TABLE "public"."projects"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "client_name" DROP DEFAULT;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "client_name" TYPE character varying(255) USING "client_name"::character varying(255);

ALTER TABLE "public"."proposals"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "created_at" DROP NOT NULL;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "status" TYPE character varying(50) USING "status"::character varying(50);

ALTER TABLE "public"."proposals"
  ALTER COLUMN "status" SET DEFAULT 'draft'::character varying;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."purchase_orders"
  ALTER COLUMN "created_at" DROP NOT NULL;

ALTER TABLE "public"."receivables"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."receivables"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."receivables"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."rfis"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."rfis"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."rfis"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."rfp"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."rfp"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."rfp"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."rfq"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."rfq"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."rfq"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."submittals"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."submittals"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."submittals"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."tasks"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."tasks"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."tasks"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "employee_name" DROP NOT NULL;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "hourly_cost" DROP DEFAULT;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "hourly_cost" TYPE numeric(12,2) USING "hourly_cost"::numeric(12,2);

ALTER TABLE "public"."timecards"
  ALTER COLUMN "hourly_cost" SET DEFAULT 0;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "overtime_hours" DROP DEFAULT;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "overtime_hours" TYPE numeric(5,2) USING "overtime_hours"::numeric(5,2);

ALTER TABLE "public"."timecards"
  ALTER COLUMN "overtime_hours" SET DEFAULT 0;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "regular_hours" DROP DEFAULT;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "regular_hours" TYPE numeric(5,2) USING "regular_hours"::numeric(5,2);

ALTER TABLE "public"."timecards"
  ALTER COLUMN "regular_hours" SET DEFAULT 0;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."vendors"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."vendors"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."vendors"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."warranty"
  ALTER COLUMN "company_id" DROP NOT NULL;

ALTER TABLE "public"."warranty"
  ALTER COLUMN "status" DROP NOT NULL;

ALTER TABLE "public"."warranty"
  ALTER COLUMN "title" DROP NOT NULL;

ALTER TABLE "public"."commissioning"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."companies"
  ALTER COLUMN "default_terms" SET DEFAULT 'Payment due within 30 days of invoice. This proposal is valid for 30 days.'::text;

ALTER TABLE "public"."companies"
  ALTER COLUMN "province" SET DEFAULT 'SK'::text;

ALTER TABLE "public"."companies"
  ALTER COLUMN "subscription_status" SET DEFAULT 'none'::text;

ALTER TABLE "public"."company_users"
  ALTER COLUMN "role" SET DEFAULT 'electrician'::text;

ALTER TABLE "public"."crm"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."daily_logs"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."documents"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."drawings"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."employees"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."equipment"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."estimates"
  ALTER COLUMN "created_at" SET DEFAULT timezone('utc'::text, now());

ALTER TABLE "public"."estimates"
  ALTER COLUMN "status" SET DEFAULT 'Draft'::text;

ALTER TABLE "public"."fleet"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."hiring"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."inspections"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "holdback_pct" SET DEFAULT 0;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "issue_date" SET DEFAULT CURRENT_DATE;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "status" SET DEFAULT 'Draft'::text;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "tax_pct" SET DEFAULT 5;

ALTER TABLE "public"."invoices"
  ALTER COLUMN "total" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_labour" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_material" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "actual_other" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_labour" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_material" SET DEFAULT 0;

ALTER TABLE "public"."job_costing"
  ALTER COLUMN "budget_other" SET DEFAULT 0;

ALTER TABLE "public"."maintenance"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."payables"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."projects"
  ALTER COLUMN "contract_value" SET DEFAULT 0;

ALTER TABLE "public"."projects"
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "public"."projects"
  ALTER COLUMN "id" SET DEFAULT extensions.uuid_generate_v4();

ALTER TABLE "public"."projects"
  ALTER COLUMN "status" SET DEFAULT 'active'::character varying;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "public"."proposals"
  ALTER COLUMN "id" SET DEFAULT extensions.uuid_generate_v4();

ALTER TABLE "public"."proposals"
  ALTER COLUMN "status" SET DEFAULT 'draft'::character varying;

ALTER TABLE "public"."purchase_orders"
  ALTER COLUMN "status" SET DEFAULT 'draft'::text;

ALTER TABLE "public"."receivables"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."rfis"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."rfp"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."rfq"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."stripe_events"
  ALTER COLUMN "created_at" SET DEFAULT timezone('utc'::text, now());

ALTER TABLE "public"."submittals"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."tasks"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "hourly_cost" SET DEFAULT 0;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "overtime_hours" SET DEFAULT 0;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "regular_hours" SET DEFAULT 0;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "status" SET DEFAULT 'open'::text;

ALTER TABLE "public"."timecards"
  ALTER COLUMN "work_date" SET DEFAULT CURRENT_DATE;

ALTER TABLE "public"."vendors"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

ALTER TABLE "public"."warranty"
  ALTER COLUMN "status" SET DEFAULT 'Active'::text;

CREATE OR REPLACE FUNCTION public.add_assembly_to_estimate (
  p_estimate     uuid,
  p_assembly     uuid,
  p_quantity     numeric,
  p_labour_class text    DEFAULT NULL::text
)
  RETURNS integer
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); e estimate_headers; a assemblies; it record; co companies;
        rate numeric; hrs numeric := 0; pos int; n int := 0;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'quantity must be greater than zero'; end if;
  select * into e from estimate_headers where id = p_estimate and company_id = cid;
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  select * into a from assemblies where id = p_assembly and company_id = cid;
  if not found then raise exception 'assembly not found'; end if;
  select * into co from companies where id = cid;
  select coalesce(max(position), -1) + 1 into pos from estimate_lines where estimate_id = p_estimate;
  for it in select ai.*, m.description m_desc, m.unit m_unit, m.unit_cost m_cost
            from assembly_items ai left join material_catalog m on m.id = ai.material_id
            where ai.assembly_id = a.id order by ai.position, ai.id loop
    if it.item_type = 'material' then
      insert into estimate_lines(company_id, estimate_id, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, material_id)
      values (cid, p_estimate, pos, 'material', coalesce(it.description, it.m_desc, 'Material'),
              round(p_quantity * it.qty_per_unit * (1 + it.waste_pct/100), 3), coalesce(it.unit, it.m_unit, 'ea'),
              coalesce(it.m_cost, it.unit_cost, 0), co.default_material_markup, a.name, a.id, it.material_id);
      pos := pos + 1; n := n + 1;
    else hrs := hrs + p_quantity * it.hours_per_unit; end if;
  end loop;
  if hrs > 0 then
    if p_labour_class is not null and p_labour_class <> '' then
      select hourly_rate + coalesce(burden_rate, 0) into rate from labour_rates where company_id = cid and classification = p_labour_class limit 1;
      if rate is null then raise exception 'labour rate not found: %', p_labour_class; end if;
    else
      select avg(hourly_rate + coalesce(burden_rate, 0)) into rate from labour_rates where company_id = cid;
      if rate is null then raise exception 'add at least one labour rate first (Team & Rates)'; end if;
    end if;
    insert into estimate_lines(company_id, estimate_id, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, labour_hours)
    values (cid, p_estimate, pos, 'labour', 'Labour - ' || a.name, round(hrs * e.labour_factor, 2), 'hr', round(rate, 2), co.default_labour_markup, a.name, a.id, round(hrs, 2));
    n := n + 1;
  end if;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.add_manual_timecard (
  p_project   uuid,
  p_work_date date,
  p_hours     numeric,
  p_notes     text    DEFAULT NULL::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); tid uuid; s record;
begin
  if p_hours is null or p_hours <= 0 or p_hours > 24 then raise exception 'hours must be between 0 and 24'; end if;
  perform 1 from projects where id = p_project and company_id = cid;
  if not found then raise exception 'project not found'; end if;
  select * into s from public.split_hours(p_hours, cid);
  insert into timecards(company_id, project_id, user_id, work_date, regular_hours, overtime_hours, notes, status, name)
  values (cid, p_project, auth.uid(), p_work_date, s.reg, s.ot, p_notes, 'open', 'Timecard') returning id into tid;
  return tid;
end $function$;

CREATE OR REPLACE FUNCTION public.client_decide_proposal (
  p_proposal    uuid,
  p_accept      boolean,
  p_signer_name text    DEFAULT NULL::text,
  p_ip          text    DEFAULT NULL::text,
  p_ua          text    DEFAULT NULL::text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare p proposal_headers; h text;
begin
  if public.current_company_role() <> 'client' then raise exception 'forbidden'; end if;
  select * into p from proposal_headers where id = p_proposal and company_id = public.current_company_id() and customer_id = public.current_customer_id() for update;
  if not found then raise exception 'proposal not found'; end if;
  if p.status <> 'sent' then raise exception 'proposal is % and cannot be decided', p.status; end if;
  if p.valid_until is not null and p.valid_until < current_date then raise exception 'proposal has expired'; end if;
  if p_accept then
    if length(trim(coalesce(p_signer_name,''))) < 3 then raise exception 'your full name is required to sign'; end if;
    select encode(digest(p.id::text || '|' || p.total::text || '|' || coalesce((select string_agg(l.description || ':' || l.quantity::text || ':' || l.total::text || ':' || l.is_optional::text || ':' || l.selected::text, ';' order by l.position)
              from proposal_lines l where l.proposal_id = p.id), ''), 'sha256'), 'hex') into h;
    insert into proposal_signatures(company_id, proposal_id, signer_name, signer_user_id, ip, user_agent, total_at_signing, document_hash)
    values (p.company_id, p.id, trim(p_signer_name), auth.uid(), p_ip, left(p_ua, 300), p.total, h);
  end if;
  update proposal_headers set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now() where id = p.id;
  update estimate_headers set status = case when p_accept then 'approved' else 'rejected' end where id = p.estimate_id;
  return case when p_accept then 'accepted' else 'declined' end;
end $function$;

CREATE OR REPLACE FUNCTION public.client_select_options (
  p_proposal uuid,
  p_selected uuid[]
)
  RETURNS numeric
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare p proposal_headers; r numeric;
begin
  if public.current_company_role() <> 'client' then raise exception 'forbidden'; end if;
  select * into p from proposal_headers where id = p_proposal and company_id = public.current_company_id() and customer_id = public.current_customer_id() for update;
  if not found then raise exception 'proposal not found'; end if;
  if p.status <> 'sent' then raise exception 'proposal is % and cannot be changed', p.status; end if;
  update proposal_lines set selected = (id = any(coalesce(p_selected, '{}'))) where proposal_id = p.id and is_optional;
  perform public.recalc_proposal(p.id);
  select total into r from proposal_headers where id = p.id; return r;
end $function$;

CREATE OR REPLACE FUNCTION public.clock_in (
  p_project uuid
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); tid uuid;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  perform 1 from projects where id = p_project and company_id = cid and status = 'active';
  if not found then raise exception 'project not found or not active'; end if;
  if exists (select 1 from timecards where user_id = auth.uid() and clock_in is not null and clock_out is null) then
    raise exception 'already clocked in'; end if;
  insert into timecards(company_id, project_id, user_id, clock_in, work_date, status, name)
  values (cid, p_project, auth.uid(), now(), current_date, 'open', 'Timecard') returning id into tid;
  return tid;
end $function$;

CREATE OR REPLACE FUNCTION public.clock_out (
  p_timecard uuid
)
  RETURNS numeric
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare tc timecards; hrs numeric; s record;
begin
  select * into tc from timecards where id = p_timecard and user_id = auth.uid() and status = 'open' and clock_out is null for update;
  if not found then raise exception 'no open clock-in found'; end if;
  hrs := least(24, round(extract(epoch from (now() - tc.clock_in)) / 3600.0, 2));
  select * into s from public.split_hours(hrs, tc.company_id);
  update timecards set clock_out = now(), regular_hours = s.reg, overtime_hours = s.ot where id = tc.id;
  return hrs;
end $function$;

CREATE OR REPLACE FUNCTION public.company_billing_ids()
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_row jsonb;
begin
  if coalesce(public.user_rank(), 0) < 4 then
    raise exception 'Only the owner or an admin can see billing details.' using errcode = '42501';
  end if;
  select jsonb_build_object('stripe_customer_id', c.stripe_customer_id, 'stripe_subscription_id', c.stripe_subscription_id) into v_row
  from public.companies c where c.id = public.user_company_id();
  return v_row;
end $function$;

CREATE OR REPLACE FUNCTION public.company_has_access()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce((select subscription_status in ('active','trialing') or now() < trial_ends_at
                   from companies where id = public.current_company_id()), false) $function$;

CREATE OR REPLACE FUNCTION public.create_change_order (
  p_project       uuid,
  p_title         text,
  p_description   text,
  p_labour_cost   numeric,
  p_labour_hours  numeric,
  p_material_cost numeric,
  p_other_cost    numeric,
  p_price         numeric
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); new_id uuid;
begin
  perform 1 from projects where id = p_project and company_id = cid; if not found then raise exception 'project not found'; end if;
  if coalesce(trim(p_title),'') = '' then raise exception 'title is required'; end if;
  insert into project_change_orders(company_id, project_id, co_number, title, description, labour_cost, labour_hours, material_cost, other_cost, price, status)
  values (cid, p_project, public.next_number(cid,'co','CO'), trim(p_title), p_description, coalesce(p_labour_cost,0), coalesce(p_labour_hours,0), coalesce(p_material_cost,0), coalesce(p_other_cost,0), coalesce(p_price,0), 'draft') returning project_change_orders.id into new_id;
  return new_id;
end $function$;

CREATE OR REPLACE FUNCTION public.create_company (
  p_name      text,
  p_province  text,
  p_full_name text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_company uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  if exists (
    select 1
    from public.company_users
    where user_id = auth.uid()
  ) then
    raise exception 'You already belong to a company' using errcode = '23505';
  end if;

  insert into public.companies (
    name,
    province
  )
  values (
    trim(p_name),
    upper(p_province)
  )
  returning id into v_company;

  insert into public.company_users (
    user_id,
    company_id,
    role,
    name
  )
  values (
    auth.uid(),
    v_company,
    'owner',
    nullif(trim(p_full_name), '')
  );

  return v_company;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_estimate_for_customer (
  p_customer uuid,
  p_title    text,
  p_scope    text    DEFAULT NULL::text,
  p_tax_pct  numeric DEFAULT 0
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); eid uuid;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  perform 1 from customers where id = p_customer and company_id = cid;
  if not found then raise exception 'customer not found'; end if;
  insert into estimate_headers(company_id, customer_id, estimate_number, title, scope, tax_pct, status)
  values (cid, p_customer, public.next_number(cid,'estimate','EST'), p_title, p_scope, coalesce(p_tax_pct,0), 'draft')
  returning id into eid;
  return eid;
end $function$;

CREATE OR REPLACE FUNCTION public.create_estimate_from_template (
  p_customer uuid,
  p_template uuid,
  p_title    text DEFAULT NULL::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); t estimate_templates; eid uuid;
begin
  select * into t from estimate_templates where id = p_template and company_id = cid; if not found then raise exception 'template not found'; end if;
  perform 1 from customers where id = p_customer and company_id = cid; if not found then raise exception 'customer not found'; end if;
  insert into estimate_headers(company_id, customer_id, estimate_number, title, status, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions)
  values (cid, p_customer, public.next_number(cid,'estimate','EST'), coalesce(nullif(trim(p_title),''), t.name), 'draft', t.labour_factor, t.contingency_pct, t.overhead_pct, t.tax_pct, t.tax2_pct, t.inclusions, t.exclusions) returning id into eid;
  insert into estimate_lines(company_id, estimate_id, position, item_type, description, unit, quantity, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional)
  select cid, eid, l.position, l.item_type, l.description, l.unit,
         case when l.item_type = 'labour' and l.labour_hours is not null then round(l.labour_hours * t.labour_factor, 2) else l.quantity end,
         coalesce(case when l.item_type = 'material' then m.unit_cost end, l.unit_cost), l.markup, l.group_label, l.assembly_id, l.material_id, l.labour_hours, l.is_optional
  from estimate_template_lines l left join material_catalog m on m.id = l.material_id where l.template_id = p_template;
  return eid;
end $function$;

CREATE OR REPLACE FUNCTION public.create_project_from_proposal (
  p_proposal uuid,
  p_start    date DEFAULT NULL::date
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare p proposal_headers; prj uuid;
begin
  select * into p from proposal_headers where id = p_proposal for update;
  if not found then raise exception 'proposal not found'; end if;
  if p.status <> 'accepted' then raise exception 'proposal must be accepted first (is %)', p.status; end if;
  select id into prj from projects where proposal_id = p.id;
  if prj is not null then return prj; end if;
  insert into projects(company_id, customer_id, proposal_id, project_number, project_name, status, contract_value, start_date)
  values (p.company_id, p.customer_id, p.id, public.next_number(p.company_id,'project','PRJ'), p.title, 'active', p.subtotal, p_start) returning id into prj;
  insert into job_costing(company_id, project_id, budget_labour, budget_hours, budget_material, budget_other)
  select p.company_id, prj,
    coalesce(sum(quantity*unit_cost) filter (where item_type='labour'),0), coalesce(sum(quantity) filter (where item_type='labour'),0),
    coalesce(sum(quantity*unit_cost) filter (where item_type='material'),0), coalesce(sum(quantity*unit_cost) filter (where item_type not in ('labour','material')),0)
  from proposal_lines where proposal_id = p.id and (not is_optional or selected)
  on conflict (project_id) do update set budget_labour = excluded.budget_labour, budget_hours = excluded.budget_hours, budget_material = excluded.budget_material, budget_other = excluded.budget_other;
  update estimate_headers set status = 'converted' where id = p.estimate_id;
  return prj;
end $function$;

CREATE OR REPLACE FUNCTION public.create_proposal_from_estimate (
  p_estimate   uuid,
  p_terms      text    DEFAULT NULL::text,
  p_valid_days integer DEFAULT 30
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare e estimate_headers; t record; pid uuid; pos int;
begin
  select * into e from estimate_headers where id = p_estimate for update;
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % - only a draft can become a proposal', e.status; end if;
  if not exists (select 1 from estimate_lines where estimate_id = e.id and not is_optional) then raise exception 'estimate has no lines (optional items alone are not enough)'; end if;
  if public.estimate_needs_approval(e.id) and e.approval_status <> 'approved' and not public.has_company_role(array['owner','admin']) then
    raise exception 'approval required before this estimate can become a proposal'; end if;
  select * into t from public.estimate_totals(e.id);
  insert into proposal_headers(company_id, estimate_id, customer_id, proposal_number, title, scope, terms, inclusions, exclusions, subtotal, tax, total, valid_until, status,
                               tax_pct, tax2_pct, contingency_pct, overhead_pct)
  values (e.company_id, e.id, e.customer_id, public.next_number(e.company_id,'proposal','PRO'), e.title, e.scope, p_terms, e.inclusions, e.exclusions,
          t.subtotal, t.tax, t.total, current_date + p_valid_days, 'pending', e.tax_pct, e.tax2_pct, e.contingency_pct, e.overhead_pct) returning id into pid;
  insert into proposal_lines(company_id, proposal_id, position, item_type, description, unit, quantity, unit_cost, markup, total, group_label, is_optional, material_id)
  select e.company_id, pid, coalesce(position,0), item_type, description, unit, quantity, unit_cost, markup, total, group_label, is_optional, material_id
  from estimate_lines where estimate_id = e.id order by position;
  select coalesce(max(position),0)+1 into pos from proposal_lines where proposal_id = pid;
  if e.contingency_pct > 0 then
    insert into proposal_lines(company_id, proposal_id, position, item_type, description, quantity, unit_cost, markup, total, group_label, is_adder)
    values (e.company_id, pid, pos, 'other', 'Contingency', 1, 0, 0, t.contingency, 'Contingency', true); pos := pos + 1; end if;
  if e.overhead_pct > 0 then
    insert into proposal_lines(company_id, proposal_id, position, item_type, description, quantity, unit_cost, markup, total, group_label, is_adder)
    values (e.company_id, pid, pos, 'other', 'Overhead and profit', 1, 0, 0, t.overhead, 'Overhead and profit', true); end if;
  update estimate_headers set status = 'sent' where id = e.id;
  return pid;
end $function$;

CREATE OR REPLACE FUNCTION public.current_company_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select company_id
  from public.company_users
  where user_id = auth.uid()
  order by (
    company_id::text =
    nullif(auth.jwt() -> 'app_metadata' ->> 'company_id', '')
  ) desc nulls last,
  created_at
  limit 1
$function$;

CREATE OR REPLACE FUNCTION public.current_company_role()
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select role
  from public.company_users
  where user_id = auth.uid()
    and company_id = public.current_company_id()
  limit 1
$function$;

CREATE OR REPLACE FUNCTION public.current_customer_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select customer_id
  from public.company_users
  where user_id = auth.uid()
    and company_id = public.current_company_id()
    and role = 'client'
$function$;

CREATE OR REPLACE FUNCTION public.dashboard_figures (
  p_today date,
  p_zone  text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SET search_path TO ''
  AS $function$
declare
  v_rank integer := coalesce(public.user_rank(), 0);
  v_monday date;
  v_out jsonb;
  v_part jsonb;
begin
  if v_rank < 1 then
    raise exception 'Sign in to a company first.' using errcode = '42501';
  end if;
  if p_today is null or not isfinite(p_today) then
    raise exception 'A date is required.' using errcode = '22023';
  end if;
  v_monday := p_today - (extract(isodow from p_today)::integer - 1);

  select jsonb_build_object('labour', jsonb_build_object(
    'week_start', v_monday,
    'regular', coalesce(sum(t.regular_hours) filter (where abs(t.regular_hours) < 1e15), 0),
    'overtime', coalesce(sum(t.overtime_hours) filter (where abs(t.overtime_hours) < 1e15), 0),
    'cards', count(*)))
  into v_out
  from public.timecards t
  where t.status <> 'Rejected' and t.work_date between v_monday and v_monday + 6;

  if v_rank >= 2 then
    select jsonb_build_object(
      'total', count(*),
      'fresh', count(*) filter (where a.age <= 3),
      'waiting', count(*) filter (where a.age between 4 and 7),
      'old', count(*) filter (where a.age > 7),
      'oldest_work_date', min(a.work_date))
    into v_part
    from (
      select t.work_date, p_today - (t.created_at at time zone p_zone)::date as age
      from public.timecards t where t.status = 'Submitted'
    ) a;
    v_out := v_out || jsonb_build_object('timecards', v_part);
  end if;

  if v_rank >= 3 then
    select jsonb_build_object(
      'total', round(
        coalesce((select sum(coalesce(p."totalAmount", p.amount)) from public.proposals p where p.status = 'Sent' and abs(coalesce(p."totalAmount", p.amount)) < 1e15), 0)
        + coalesce(sum(e.total_bid) filter (where abs(e.total_bid) < 1e15), 0), 2),
      'proposals', (select count(*) from public.proposals p where p.status = 'Sent'),
      'estimates', count(*))
    into v_part
    from public.estimates e
    where e.status = 'Submitted';
    v_out := v_out || jsonb_build_object('pipeline', v_part);
  end if;

  if v_rank >= 4 then
    v_out := v_out || jsonb_build_object('receivables', jsonb_build_object(
      'outstanding', 0, 'overdue', 0, 'overdue_count', 0,
      'over_30', 0, 'over_60', 0, 'over_90', 0));

    select jsonb_build_object(
      'total', round(coalesce(sum(i.holdback) filter (where abs(i.holdback) < 1e15), 0), 2),
      'invoices', count(*) filter (where coalesce(i.holdback, 0) <> 0),
      'past_release', 0)
    into v_part
    from public.invoices i
    where i.status in ('Sent', 'Overdue', 'Paid');
    v_out := v_out || jsonb_build_object('holdback', v_part);
  end if;

  return v_out;
end;
$function$;

CREATE OR REPLACE FUNCTION public.decide_change_order (
  p_co            uuid,
  p_approve       boolean,
  p_customer_name text    DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare co project_change_orders;
begin
  select * into co from project_change_orders where id = p_co and company_id = public.current_company_id() for update; if not found then raise exception 'change order not found'; end if;
  if co.status not in ('draft','submitted') then raise exception 'change order is % already', co.status; end if;
  if p_approve then
    if length(trim(coalesce(p_customer_name,''))) < 3 then raise exception 'name of the customer who approved is required'; end if;
    update projects set contract_value = contract_value + co.price where id = co.project_id;
    update job_costing set budget_labour = budget_labour + co.labour_cost, budget_hours = budget_hours + co.labour_hours, budget_material = budget_material + co.material_cost, budget_other = budget_other + co.other_cost where project_id = co.project_id;
    update project_change_orders set status = 'approved', customer_approved_by = trim(p_customer_name), approved_at = now() where id = co.id;
  else update project_change_orders set status = 'rejected' where id = co.id; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dismiss_alert (
  p_alert uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_bucket text;
begin
  select a.bucket into v_bucket from public.alerts a where a.id = p_alert;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;
  insert into public.alert_member_state as s (alert_id, user_id, dismissed_bucket)
  values (p_alert, auth.uid(), v_bucket)
  on conflict (alert_id, user_id) do update set dismissed_bucket = excluded.dismissed_bucket, updated_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.duplicate_estimate (
  p_estimate uuid
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); e estimate_headers; nid uuid;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = cid;
  if not found then raise exception 'estimate not found'; end if;
  insert into estimate_headers(company_id, customer_id, estimate_number, title, scope, tax_pct, tax2_pct, status, labour_factor, contingency_pct, overhead_pct, inclusions, exclusions)
  values (cid, e.customer_id, public.next_number(cid,'estimate','EST'), e.title || ' (revised)', e.scope, e.tax_pct, e.tax2_pct, 'draft', e.labour_factor, e.contingency_pct, e.overhead_pct, e.inclusions, e.exclusions)
  returning id into nid;
  insert into estimate_lines(company_id, estimate_id, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional)
  select cid, nid, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional from estimate_lines where estimate_id = p_estimate;
  return nid;
end $function$;

CREATE OR REPLACE FUNCTION public.estimate_line_calc()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare par record;
begin
  if tg_op = 'DELETE' then
    select company_id, status into par from estimate_headers where id = old.estimate_id;
    if par.status is not null and par.status <> 'draft' then raise exception 'estimate is % and locked', par.status; end if;
    return old;
  end if;
  select company_id, status into par from estimate_headers where id = new.estimate_id;
  if par.company_id is null then raise exception 'estimate not found'; end if;
  if par.status <> 'draft' then raise exception 'estimate is % and locked', par.status; end if;
  new.company_id := par.company_id;
  new.item_type  := coalesce(new.item_type, 'material');
  if new.item_type not in ('labour','material','equipment','subcontract','other') then
    raise exception 'item_type must be labour, material, equipment, subcontract or other'; end if;
  new.total := round(coalesce(new.quantity,0) * coalesce(new.unit_cost,0) * (1 + coalesce(new.markup,0)/100), 2);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.estimate_needs_approval (
  p_estimate uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SET search_path TO ''
  AS $function$
declare t record; co companies; m numeric;
begin
  select * into co from companies where id = public.current_company_id();
  select * into t from public.estimate_totals(p_estimate);
  if co.approval_threshold > 0 and t.total >= co.approval_threshold then return true; end if;
  if co.approval_below_margin and t.subtotal > 0 then
    m := (t.subtotal - t.cost) / t.subtotal * 100; if m < co.target_margin_pct then return true; end if;
  end if;
  return false;
end $function$;

CREATE OR REPLACE FUNCTION public.estimate_totals (
  p_estimate uuid
)
  RETURNS TABLE (
    cost           numeric,
    lines_total    numeric,
    contingency    numeric,
    overhead       numeric,
    subtotal       numeric,
    tax            numeric,
    total          numeric,
    optional_total numeric
  )
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  with x as (
    select h.contingency_pct c, h.overhead_pct o, (h.tax_pct + h.tax2_pct) t,
           coalesce(sum(l.quantity*l.unit_cost) filter (where not l.is_optional),0)::numeric cost,
           coalesce(sum(l.total) filter (where not l.is_optional),0)::numeric lt,
           coalesce(sum(l.total) filter (where l.is_optional),0)::numeric opt
    from estimate_headers h left join estimate_lines l on l.estimate_id = h.id where h.id = p_estimate group by h.id),
  y as (select *, round(lt*c/100,2) cont from x),
  z as (select *, round((lt+cont)*o/100,2) oh from y),
  w as (select *, (lt+cont+oh) sub from z)
  select cost, lt, cont, oh, sub, round(sub*t/100,2), round(sub*(1+t/100),2), opt from w $function$;

CREATE OR REPLACE FUNCTION public.generate_purchase_orders (
  p_project uuid
)
  RETURNS integer
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); prj projects; r record; poid uuid; n int := 0;
begin
  select * into prj from projects where id = p_project and company_id = cid; if not found then raise exception 'project not found'; end if;
  delete from purchase_orders where project_id = p_project and status = 'draft';
  for r in select coalesce(nullif(m.supplier,''), 'Unassigned') sup from proposal_lines l left join material_catalog m on m.id = l.material_id
           where l.proposal_id = prj.proposal_id and l.item_type = 'material' and (not l.is_optional or l.selected) group by 1 order by 1 loop
    insert into purchase_orders(company_id, project_id, po_number, supplier) values (cid, p_project, public.next_number(cid,'po','PO'), r.sup) returning id into poid;
    insert into purchase_order_lines(company_id, po_id, material_id, description, unit, quantity, unit_cost)
    select cid, poid, l.material_id, l.description, l.unit, round(sum(l.quantity), 3), max(l.unit_cost)
    from proposal_lines l left join material_catalog m on m.id = l.material_id
    where l.proposal_id = prj.proposal_id and l.item_type = 'material' and (not l.is_optional or l.selected) and coalesce(nullif(m.supplier,''), 'Unassigned') = r.sup
    group by l.material_id, l.description, l.unit;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.has_company_role (
  roles text[]
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce(public.current_company_role() = any(roles), false) $function$;

CREATE OR REPLACE FUNCTION public.list_my_alerts (
  p_today date,
  p_limit integer DEFAULT 100
)
  RETURNS SETOF public.alerts
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select a.* from public.alerts a
  left join public.alert_member_state s on s.alert_id = a.id and s.user_id = auth.uid()
  where a.resolved_at is null
    and s.dismissed_bucket is distinct from a.bucket
    and (s.snoozed_until is null or s.snoozed_until <= p_today)
  order by case a.severity when 'critical' then 0 when 'warning' then 1 else 2 end, a.due_on nulls last, a.created_at desc, a.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
$function$;

CREATE OR REPLACE FUNCTION public.mark_group_optional (
  p_estimate uuid,
  p_group    text,
  p_optional boolean
)
  RETURNS integer
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare n int; e estimate_headers;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = public.current_company_id();
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  update estimate_lines set is_optional = p_optional where estimate_id = p_estimate and group_label = p_group;
  get diagnostics n = row_count; return n;
end $function$;

CREATE OR REPLACE FUNCTION public.my_alert_summary (
  p_today date
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
  select jsonb_build_object(
    'total', count(*),
    'critical', count(*) filter (where a.severity = 'critical'),
    'warning', count(*) filter (where a.severity = 'warning'),
    'info', count(*) filter (where a.severity = 'info'),
    'last_checked', (select st.last_run_at from public.automation_company_state st where st.company_id = public.user_company_id())
  )
  from public.alerts a
  left join public.alert_member_state s on s.alert_id = a.id and s.user_id = auth.uid()
  where a.resolved_at is null
    and s.dismissed_bucket is distinct from a.bucket
    and (s.snoozed_until is null or s.snoozed_until <= p_today)
$function$;

CREATE OR REPLACE FUNCTION public.next_number (
  cid    uuid,
  k      text,
  prefix text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare n int;
begin
  if cid is distinct from public.current_company_id() then raise exception 'company mismatch'; end if;
  insert into doc_counters(company_id, kind, last_value) values (cid, k, 1)
  on conflict (company_id, kind) do update set last_value = doc_counters.last_value + 1
  returning last_value into n;
  return prefix || '-' || lpad(n::text, 5, '0');
end $function$;

CREATE OR REPLACE FUNCTION public.portal_company()
  RETURNS TABLE (
    company_name text,
    address      text,
    phone        text,
    email        text,
    licence_no   text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select c.company_name, c.address, c.phone, c.email, c.licence_no from companies c where c.id = public.current_company_id() $function$;

CREATE OR REPLACE FUNCTION public.portal_company_name()
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select company_name from companies where id = public.current_company_id() $function$;

CREATE OR REPLACE FUNCTION public.portal_proposal_lines (
  p_proposal uuid
)
  RETURNS TABLE (
    id          uuid,
    description text,
    quantity    numeric,
    unit        text,
    total       numeric,
    group_label text,
    is_optional boolean,
    selected    boolean,
    is_adder    boolean
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select l.id, l.description, l.quantity, l.unit, l.total, l.group_label, l.is_optional, l.selected, l.is_adder
  from proposal_lines l join proposal_headers h on h.id = l.proposal_id
  where l.proposal_id = p_proposal and h.company_id = public.current_company_id()
    and public.current_company_role() = 'client' and h.customer_id = public.current_customer_id()
    and h.status in ('sent','accepted','declined','expired') order by l.position $function$;

CREATE OR REPLACE FUNCTION public.protect_company_billing()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    new.subscription_plan := old.subscription_plan;
    new.subscription_status := old.subscription_status;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.current_period_end := old.current_period_end;
    new.trial_ends_at := old.trial_ends_at;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.recalc_job_costing (
  p_project uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare cid uuid;
begin
  select company_id into cid from projects where id = p_project;
  if cid is null then return; end if;
  insert into job_costing(company_id, project_id) values (cid, p_project) on conflict (project_id) do nothing;
  update job_costing set
    actual_hours    = coalesce((select sum(coalesce(regular_hours,0)+coalesce(overtime_hours,0)) from timecards where project_id = p_project and status = 'approved'),0),
    actual_labour   = coalesce((select sum(total_cost) from timecards where project_id = p_project and status = 'approved'),0),
    actual_material = coalesce((select sum(amount) from project_expenses where project_id = p_project and category = 'material'),0),
    actual_other    = coalesce((select sum(amount) from project_expenses where project_id = p_project and category <> 'material'),0)
  where project_id = p_project;
end $function$;

CREATE OR REPLACE FUNCTION public.recalc_proposal (
  p uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare h proposal_headers; base numeric; cont numeric; oh numeric; sub numeric; tx numeric;
begin
  select * into h from proposal_headers where id = p and company_id = public.current_company_id();
  if not found then raise exception 'proposal not found'; end if;
  select coalesce(sum(total) filter (where not is_adder and (not is_optional or selected)), 0) into base from proposal_lines where proposal_id = p;
  cont := round(base * h.contingency_pct / 100, 2); oh := round((base + cont) * h.overhead_pct / 100, 2);
  update proposal_lines set total = cont where proposal_id = p and is_adder and group_label = 'Contingency';
  update proposal_lines set total = oh   where proposal_id = p and is_adder and group_label = 'Overhead and profit';
  sub := base + cont + oh; tx := round(sub * (h.tax_pct + h.tax2_pct) / 100, 2);
  update proposal_headers set subtotal = sub, tax = tx, total = sub + tx where id = p;
end $function$;

CREATE OR REPLACE FUNCTION public.receive_purchase_order (
  p_po uuid
)
  RETURNS numeric
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare po purchase_orders; amt numeric;
begin
  select * into po from purchase_orders where id = p_po and company_id = public.current_company_id() for update;
  if not found then raise exception 'purchase order not found'; end if;
  if po.status in ('received','cancelled') then raise exception 'purchase order is % already', po.status; end if;
  select coalesce(sum(quantity * unit_cost), 0) into amt from purchase_order_lines where po_id = po.id;
  update purchase_orders set status = 'received', received_at = now() where id = po.id;
  if po.project_id is not null then
    insert into project_expenses(company_id, project_id, category, description, vendor, amount) values (po.company_id, po.project_id, 'material', 'Received ' || po.po_number, po.supplier, round(amt, 2));
  end if;
  return round(amt, 2);
end $function$;

CREATE OR REPLACE FUNCTION public.record_outcome (
  p_proposal uuid,
  p_reason   text,
  p_notes    text DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  update proposal_headers set outcome_reason = p_reason, outcome_notes = p_notes where id = p_proposal and company_id = public.current_company_id();
  if not found then raise exception 'proposal not found'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.reprice_estimate (
  p_estimate uuid
)
  RETURNS integer
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare e estimate_headers; n int;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = public.current_company_id();
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  with u as (update estimate_lines l set unit_cost = m.unit_cost
             from material_catalog m where l.estimate_id = p_estimate and l.material_id = m.id and l.item_type = 'material' and l.unit_cost is distinct from m.unit_cost
             returning 1) select count(*) into n from u;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.request_estimate_approval (
  p_estimate uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  update estimate_headers set approval_status = 'pending', approval_note = null
   where id = p_estimate and company_id = public.current_company_id() and status = 'draft';
  if not found then raise exception 'estimate not found or locked'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.review_estimate_approval (
  p_estimate uuid,
  p_approve  boolean,
  p_note     text    DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if not public.has_company_role(array['owner','admin']) then raise exception 'forbidden: only owners and admins can approve'; end if;
  update estimate_headers set approval_status = case when p_approve then 'approved' else 'rejected' end, approval_note = p_note, approved_by = auth.uid()
   where id = p_estimate and company_id = public.current_company_id() and approval_status = 'pending';
  if not found then raise exception 'estimate is not awaiting approval'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.review_timecard (
  p_timecard uuid,
  p_approve  boolean
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare tc timecards; rate numeric; mult numeric; cls text; r text := public.current_company_role();
begin
  if r is null or r not in ('owner','admin','project_manager','foreman') then raise exception 'forbidden'; end if;
  select * into tc from timecards where id = p_timecard and company_id = public.current_company_id() for update;
  if not found then raise exception 'timecard not found'; end if;
  if tc.status <> 'submitted' then raise exception 'timecard not awaiting review (is %)', tc.status; end if;
  if tc.user_id = auth.uid() and r not in ('owner','admin') then raise exception 'you cannot approve your own timecard'; end if;
  if not p_approve then
    update timecards set status = 'rejected', approved_by = null, approved_at = now() where id = tc.id;   -- approved_by stays null so the worker can fix and resubmit
    return;
  end if;
  select labour_classification into cls from company_users where user_id = tc.user_id and company_id = tc.company_id;
  select hourly_rate + coalesce(burden_rate,0) into rate from labour_rates where company_id = tc.company_id and classification = cls limit 1;
  if rate is null then raise exception 'no labour rate found for this employee - set their classification and add it to labour rates'; end if;
  select overtime_multiplier into mult from companies where id = tc.company_id;
  update timecards set status = 'approved', approved_by = auth.uid(), approved_at = now(), hourly_cost = rate,
     total_cost = round(coalesce(regular_hours,0)*rate + coalesce(overtime_hours,0)*rate*coalesce(mult,1.5), 2)
   where id = tc.id;
  perform public.recalc_job_costing(tc.project_id);
end $function$;

CREATE OR REPLACE FUNCTION public.save_estimate_as_template (
  p_estimate uuid,
  p_name     text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); e estimate_headers; tid uuid;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = cid; if not found then raise exception 'estimate not found'; end if;
  if coalesce(trim(p_name),'') = '' then raise exception 'template name is required'; end if;
  insert into estimate_templates(company_id, name, description, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions)
  values (cid, trim(p_name), e.title, e.labour_factor, e.contingency_pct, e.overhead_pct, e.tax_pct, e.tax2_pct, e.inclusions, e.exclusions) returning id into tid;
  insert into estimate_template_lines(company_id, template_id, position, item_type, description, unit, quantity, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional)
  select cid, tid, position, item_type, description, unit, quantity, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional from estimate_lines where estimate_id = p_estimate;
  return tid;
end $function$;

CREATE OR REPLACE FUNCTION public.seed_starter_library()
  RETURNS text
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare cid uuid := public.current_company_id(); a uuid; m record;
  mid_emt uuid; mid_conn uuid; mid_coup uuid; mid_strap uuid; mid_box uuid; mid_ring uuid; mid_rec uuid; mid_plate uuid;
  mid_c12 uuid; mid_c14 uuid; mid_nut uuid; mid_pot uuid; mid_sw uuid; mid_cstrap uuid;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  if exists (select 1 from assemblies where company_id = cid) then return 'Library already has assemblies - nothing added'; end if;
  insert into material_catalog(company_id, sku, description, category, unit, unit_cost, supplier) values
    (cid,'EMT-075','3/4" EMT conduit','Conduit','ft',1.10,'Sample'),
    (cid,'EMT-075-CON','3/4" EMT set-screw connector','Conduit','ea',0.85,'Sample'),
    (cid,'EMT-075-CPL','3/4" EMT set-screw coupling','Conduit','ea',0.80,'Sample'),
    (cid,'STR-075','3/4" one-hole EMT strap','Conduit','ea',0.30,'Sample'),
    (cid,'BOX-4S','4" square box, 2-1/8" deep','Boxes','ea',3.50,'Sample'),
    (cid,'RING-4S1','4" square 1-gang plaster ring','Boxes','ea',1.80,'Sample'),
    (cid,'REC-15','Duplex receptacle 15A','Devices','ea',2.25,'Sample'),
    (cid,'PLT-1G','Device plate, 1-gang','Devices','ea',0.60,'Sample'),
    (cid,'SW-15','Single-pole switch 15A','Devices','ea',2.50,'Sample'),
    (cid,'NMD-12-2','12/2 NMD90 cable','Wire','ft',0.85,'Sample'),
    (cid,'NMD-14-2','14/2 NMD90 cable','Wire','ft',0.55,'Sample'),
    (cid,'WC-YEL','Wire connector','Wire','ea',0.15,'Sample'),
    (cid,'CSTR-NM','NMD cable strap','Wire','ea',0.12,'Sample'),
    (cid,'LED-POT6','6" LED pot light','Lighting','ea',14.00,'Sample');
  select id into mid_emt from material_catalog where company_id=cid and sku='EMT-075';
  select id into mid_conn from material_catalog where company_id=cid and sku='EMT-075-CON';
  select id into mid_coup from material_catalog where company_id=cid and sku='EMT-075-CPL';
  select id into mid_strap from material_catalog where company_id=cid and sku='STR-075';
  select id into mid_box from material_catalog where company_id=cid and sku='BOX-4S';
  select id into mid_ring from material_catalog where company_id=cid and sku='RING-4S1';
  select id into mid_rec from material_catalog where company_id=cid and sku='REC-15';
  select id into mid_plate from material_catalog where company_id=cid and sku='PLT-1G';
  select id into mid_sw from material_catalog where company_id=cid and sku='SW-15';
  select id into mid_c12 from material_catalog where company_id=cid and sku='NMD-12-2';
  select id into mid_c14 from material_catalog where company_id=cid and sku='NMD-14-2';
  select id into mid_nut from material_catalog where company_id=cid and sku='WC-YEL';
  select id into mid_pot from material_catalog where company_id=cid and sku='LED-POT6';
  select id into mid_cstrap from material_catalog where company_id=cid and sku='CSTR-NM';

  -- 1. 100 ft of 3/4" EMT with 4 bends
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'3/4" EMT run with 4 bends','Conduit','per 100 ft','Sample: 100 ft run, 2 connectors, 9 couplings, straps every 3 ft, 4 field bends. Replace labour hours with your own productivity.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_emt,100,5,'ft'),(cid,a,2,'material',mid_conn,2,0,'ea'),(cid,a,3,'material',mid_coup,9,0,'ea'),(cid,a,4,'material',mid_strap,34,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values
    (cid,a,5,'labour','Install conduit and fittings',8.0),(cid,a,6,'labour','4 bends at 0.15 hr',0.6);
  -- 2. Duplex receptacle complete
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'Duplex receptacle 15A, 12/2 NMD90, complete','Devices','each','Sample: device, plate, box, 25 ft of cable, connectors, straps.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_rec,1,0,'ea'),(cid,a,2,'material',mid_plate,1,0,'ea'),(cid,a,3,'material',mid_box,1,0,'ea'),(cid,a,4,'material',mid_ring,1,0,'ea'),
    (cid,a,5,'material',mid_c12,25,10,'ft'),(cid,a,6,'material',mid_nut,3,0,'ea'),(cid,a,7,'material',mid_cstrap,3,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values (cid,a,8,'labour','Rough-in and finish receptacle',0.6);
  -- 3. Single-pole switch complete
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'Single-pole switch 15A, 14/2 NMD90, complete','Devices','each','Sample values.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_sw,1,0,'ea'),(cid,a,2,'material',mid_plate,1,0,'ea'),(cid,a,3,'material',mid_box,1,0,'ea'),(cid,a,4,'material',mid_ring,1,0,'ea'),
    (cid,a,5,'material',mid_c14,20,10,'ft'),(cid,a,6,'material',mid_nut,3,0,'ea'),(cid,a,7,'material',mid_cstrap,3,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values (cid,a,8,'labour','Rough-in and finish switch',0.5);
  -- 4. LED pot light
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'6" LED pot light, installed','Lighting','each','Sample values.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_pot,1,0,'ea'),(cid,a,2,'material',mid_c14,20,10,'ft'),(cid,a,3,'material',mid_nut,3,0,'ea'),(cid,a,4,'material',mid_cstrap,3,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values (cid,a,5,'labour','Cut-in and install pot light',0.5);
  return 'Added 14 sample materials and 4 sample assemblies';
end $function$;

CREATE OR REPLACE FUNCTION public.select_sub_quote (
  p_quote  uuid,
  p_markup numeric DEFAULT 10
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare q sub_quotes; e estimate_headers;
begin
  select * into q from sub_quotes where id = p_quote and company_id = public.current_company_id(); if not found then raise exception 'quote not found'; end if;
  select * into e from estimate_headers where id = q.estimate_id; if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  delete from estimate_lines where estimate_id = q.estimate_id and item_type = 'subcontract' and group_label = 'Sub: ' || q.trade;
  update sub_quotes set status = case when id = q.id then 'selected' else 'rejected' end where estimate_id = q.estimate_id and trade = q.trade;
  insert into estimate_lines(company_id, estimate_id, position, item_type, description, unit, quantity, unit_cost, markup, group_label)
  values (q.company_id, q.estimate_id, coalesce((select max(position) + 1 from estimate_lines where estimate_id = q.estimate_id), 0), 'subcontract', q.trade || ' - ' || q.vendor, 'lot', 1, q.amount, p_markup, 'Sub: ' || q.trade);
end $function$;

CREATE OR REPLACE FUNCTION public.set_labour_factor (
  p_estimate uuid,
  p_factor   numeric
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare e estimate_headers;
begin
  if p_factor is null or p_factor < 0.5 or p_factor > 3 then raise exception 'labour factor must be between 0.5 and 3'; end if;
  select * into e from estimate_headers where id = p_estimate and company_id = public.current_company_id();
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  update estimate_headers set labour_factor = p_factor where id = p_estimate;
  update estimate_lines set quantity = round(labour_hours * p_factor, 2) where estimate_id = p_estimate and item_type = 'labour' and labour_hours is not null;
end $function$;

CREATE OR REPLACE FUNCTION public.set_proposal_status (
  p_proposal uuid,
  p_status   text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare p proposal_headers;
begin
  select * into p from proposal_headers where id = p_proposal for update;
  if not found then raise exception 'proposal not found'; end if;
  if p_status = 'sent'     and p.status <> 'pending'              then raise exception 'proposal is %, cannot mark sent', p.status; end if;
  if p_status in ('accepted','declined') and p.status not in ('pending','sent') then raise exception 'proposal is % already decided', p.status; end if;
  if p_status not in ('sent','accepted','declined','expired') then raise exception 'invalid status'; end if;
  update proposal_headers set status = p_status,
     sent_at = case when p_status = 'sent' then now() else sent_at end,
     decided_at = case when p_status in ('accepted','declined') then now() else decided_at end
   where id = p.id;
  if p_status = 'accepted' then update estimate_headers set status = 'approved' where id = p.estimate_id;
  elsif p_status = 'declined' then update estimate_headers set status = 'rejected' where id = p.estimate_id; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.snooze_alert (
  p_alert uuid,
  p_until date
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if not exists (select 1 from public.alerts a where a.id = p_alert) then
    raise exception 'Alert not found' using errcode = 'P0002';
  end if;
  insert into public.alert_member_state as s (alert_id, user_id, snoozed_until)
  values (p_alert, auth.uid(), p_until)
  on conflict (alert_id, user_id) do update set snoozed_until = excluded.snoozed_until, updated_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.split_hours (
  p_total numeric,
  p_cid   uuid,
  OUT     reg numeric,
  OUT     ot numeric
)
  RETURNS record
  LANGUAGE plpgsql
  STABLE
  SET search_path TO ''
  AS $function$
declare lim numeric;
begin
  select overtime_after_hours into lim from companies where id = p_cid;
  lim := coalesce(lim, 8);
  reg := least(p_total, lim); ot := greatest(p_total - lim, 0);
end $function$;

CREATE OR REPLACE FUNCTION public.submit_timecard (
  p_timecard uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  update timecards set status = 'submitted'
   where id = p_timecard and user_id = auth.uid() and status in ('open','rejected')
     and (coalesce(regular_hours,0) + coalesce(overtime_hours,0)) > 0 and (clock_in is null or clock_out is not null);
  if not found then raise exception 'timecard not found, still clocked in, or has no hours'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.track_material_cost()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  if new.unit_cost is distinct from old.unit_cost then new.previous_cost := old.unit_cost; new.cost_changed_at := now(); end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.trg_expense_rollup()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.recalc_job_costing(old.project_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform public.recalc_job_costing(new.project_id); end if;
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.user_company_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select company_id from public.company_users where user_id = auth.uid() limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.user_rank()
  RETURNS integer
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case role
    when 'owner' then 10
    when 'admin' then 8
    when 'estimator' then 6
    when 'worker' then 2
    else 0
  end from public.company_users where user_id = auth.uid() limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.void_approval_on_edit()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare eid uuid := coalesce(new.estimate_id, old.estimate_id);
begin
  update estimate_headers set approval_status = 'not_required' where id = eid and approval_status in ('approved','rejected');
  return coalesce(new, old);
end $function$;

ALTER TABLE "public"."assembly_items"
  ADD CONSTRAINT "assembly_items_assembly_id_fkey" FOREIGN KEY (assembly_id) REFERENCES public.assemblies(id) ON DELETE CASCADE;

ALTER TABLE "public"."company_users"
  ADD CONSTRAINT "chk_company_users_role" CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text, 'electrician'::text, 'client'::text])))
    NOT VALID;

ALTER TABLE "public"."company_users"
  ADD CONSTRAINT "company_users_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."company_users"
  ADD CONSTRAINT "fk_company_users_customer" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;

ALTER TABLE "public"."estimate_headers"
  ADD CONSTRAINT "fk_estimate_headers_customer" FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE "public"."estimate_lines"
  ADD CONSTRAINT "fk_estimate_lines_estimate" FOREIGN KEY (estimate_id) REFERENCES public.estimate_headers(id) ON DELETE CASCADE;

ALTER TABLE "public"."estimate_template_lines"
  ADD CONSTRAINT "estimate_template_lines_template_id_fkey" FOREIGN KEY (template_id) REFERENCES public.estimate_templates(id) ON DELETE CASCADE;

ALTER TABLE "public"."job_costing"
  ADD CONSTRAINT "fk_job_costing_project" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE "public"."assembly_items"
  ADD CONSTRAINT "assembly_items_material_id_fkey" FOREIGN KEY (material_id) REFERENCES public.material_catalog(id) ON DELETE SET NULL;

ALTER TABLE "public"."project_change_orders"
  ADD CONSTRAINT "project_change_orders_project_id_fkey" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE "public"."project_expenses"
  ADD CONSTRAINT "fk_project_expenses_project" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE "public"."projects"
  ADD CONSTRAINT "fk_projects_customer" FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE "public"."projects"
  ADD CONSTRAINT "projects_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE "public"."proposal_headers"
  ADD CONSTRAINT "fk_proposal_headers_customer" FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE "public"."proposal_headers"
  ADD CONSTRAINT "fk_proposal_headers_estimate" FOREIGN KEY (estimate_id) REFERENCES public.estimate_headers(id);

ALTER TABLE "public"."projects"
  ADD CONSTRAINT "fk_projects_proposal" FOREIGN KEY (proposal_id) REFERENCES public.proposal_headers(id);

ALTER TABLE "public"."proposal_lines"
  ADD CONSTRAINT "proposal_lines_proposal_id_fkey" FOREIGN KEY (proposal_id) REFERENCES public.proposal_headers(id) ON DELETE CASCADE;

ALTER TABLE "public"."proposal_signatures"
  ADD CONSTRAINT "proposal_signatures_proposal_id_fkey" FOREIGN KEY (proposal_id) REFERENCES public.proposal_headers(id) ON DELETE CASCADE;

ALTER TABLE "public"."proposals"
  ADD CONSTRAINT "proposals_project_id_fkey" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE "public"."purchase_order_lines"
  ADD CONSTRAINT "purchase_order_lines_po_id_fkey" FOREIGN KEY (po_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;

ALTER TABLE "public"."purchase_orders"
  ADD CONSTRAINT "purchase_orders_company_id_po_number_key" UNIQUE (company_id, po_number);

ALTER TABLE "public"."purchase_orders"
  ADD CONSTRAINT "purchase_orders_project_id_fkey" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

ALTER TABLE "public"."purchase_orders"
  ADD CONSTRAINT "purchase_orders_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'sent'::text, 'received'::text, 'cancelled'::text])));

ALTER TABLE "public"."sub_quotes"
  ADD CONSTRAINT "sub_quotes_estimate_id_fkey" FOREIGN KEY (estimate_id) REFERENCES public.estimate_headers(id) ON DELETE CASCADE;

ALTER TABLE "public"."takeoff_items"
  ADD CONSTRAINT "takeoff_items_assembly_id_fkey" FOREIGN KEY (assembly_id) REFERENCES public.assemblies(id) ON DELETE SET NULL;

ALTER TABLE "public"."takeoff_sheets"
  ADD CONSTRAINT "takeoff_sheets_estimate_id_fkey" FOREIGN KEY (estimate_id) REFERENCES public.estimate_headers(id) ON DELETE CASCADE;

ALTER TABLE "public"."takeoff_items"
  ADD CONSTRAINT "takeoff_items_sheet_id_fkey" FOREIGN KEY (sheet_id) REFERENCES public.takeoff_sheets(id) ON DELETE CASCADE;

ALTER TABLE "public"."timecards"
  ADD CONSTRAINT "fk_timecards_project" FOREIGN KEY (project_id) REFERENCES public.projects(id);

CREATE VIEW "public"."job_costing_summary" WITH (security_invoker=true) AS  SELECT jc.company_id,
    jc.project_id,
    p.project_number,
    p.project_name,
    p.contract_value,
    jc.budget_hours,
    jc.actual_hours,
    jc.budget_labour,
    jc.actual_labour,
    jc.budget_material,
    jc.actual_material,
    jc.budget_other,
    jc.actual_other,
    ((jc.budget_labour + jc.budget_material) + jc.budget_other) AS budget_cost,
    ((jc.actual_labour + jc.actual_material) + jc.actual_other) AS actual_cost,
    (((jc.budget_labour + jc.budget_material) + jc.budget_other) - ((jc.actual_labour + jc.actual_material) + jc.actual_other)) AS cost_variance,
    (p.contract_value - ((jc.budget_labour + jc.budget_material) + jc.budget_other)) AS budget_margin,
        CASE
            WHEN (p.contract_value > (0)::numeric) THEN round((((p.contract_value - ((jc.budget_labour + jc.budget_material) + jc.budget_other)) / p.contract_value) * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS budget_margin_pct,
        CASE
            WHEN (((jc.budget_labour + jc.budget_material) + jc.budget_other) > (0)::numeric) THEN round(((((jc.actual_labour + jc.actual_material) + jc.actual_other) / ((jc.budget_labour + jc.budget_material) + jc.budget_other)) * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS budget_used_pct,
        CASE
            WHEN (jc.budget_hours > (0)::numeric) THEN round(((jc.actual_hours / jc.budget_hours) * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS hours_used_pct,
    (((jc.actual_labour + jc.actual_material) + jc.actual_other) > ((jc.budget_labour + jc.budget_material) + jc.budget_other)) AS over_budget
   FROM (public.job_costing jc
     JOIN public.projects p ON ((p.id = jc.project_id)));

CREATE VIEW "public"."productivity_summary" WITH (security_invoker=true) AS  SELECT jc.company_id,
    count(*) AS projects,
    sum(jc.budget_hours) AS budget_hours,
    sum(jc.actual_hours) AS actual_hours,
    round((sum(jc.actual_hours) / NULLIF(sum(jc.budget_hours), (0)::numeric)), 3) AS factor
   FROM (public.job_costing jc
     JOIN public.projects p ON ((p.id = jc.project_id)))
  WHERE (((p.status)::text = 'completed'::text) AND (jc.budget_hours > (0)::numeric) AND (jc.actual_hours > (0)::numeric))
  GROUP BY jc.company_id;

CREATE INDEX commissioning_company ON public.commissioning USING btree (company_id);

CREATE INDEX crm_company ON public.crm USING btree (company_id);

CREATE INDEX documents_company ON public.documents USING btree (company_id);

CREATE INDEX drawings_company ON public.drawings USING btree (company_id);

CREATE INDEX employees_company ON public.employees USING btree (company_id);

CREATE INDEX equipment_company ON public.equipment USING btree (company_id);

CREATE INDEX estimate_items_company ON public.estimate_items USING btree (company_id);

CREATE INDEX estimate_items_estimate ON public.estimate_items USING btree (estimate_id);

CREATE INDEX estimates_company ON public.estimates USING btree (company_id);

CREATE INDEX fleet_company ON public.fleet USING btree (company_id);

CREATE INDEX hiring_company ON public.hiring USING btree (company_id);

CREATE INDEX idx_assemblies_company ON public.assemblies USING btree (company_id);

CREATE INDEX idx_assembly_items_assembly ON public.assembly_items USING btree (assembly_id);

CREATE INDEX idx_company_users_user ON public.company_users USING btree (user_id);

CREATE INDEX idx_estimate_lines_estimate ON public.estimate_lines USING btree (estimate_id);

CREATE INDEX idx_po_project ON public.purchase_orders USING btree (project_id);

CREATE INDEX idx_project_expenses_project ON public.project_expenses USING btree (project_id);

CREATE INDEX idx_proposal_lines_proposal ON public.proposal_lines USING btree (proposal_id);

CREATE INDEX idx_sub_quotes_estimate ON public.sub_quotes USING btree (estimate_id);

CREATE INDEX idx_takeoff_items_sheet ON public.takeoff_items USING btree (sheet_id);

CREATE INDEX idx_timecards_project ON public.timecards USING btree (company_id, project_id, status);

CREATE INDEX idx_timecards_user ON public.timecards USING btree (user_id, work_date);

CREATE INDEX inspections_company ON public.inspections USING btree (company_id);

CREATE INDEX invoices_company ON public.invoices USING btree (company_id);

CREATE INDEX maintenance_company ON public.maintenance USING btree (company_id);

CREATE INDEX payables_company ON public.payables USING btree (company_id);

CREATE INDEX proposals_company ON public.proposals USING btree (company_id);

CREATE INDEX receivables_company ON public.receivables USING btree (company_id);

CREATE INDEX rfis_company ON public.rfis USING btree (company_id);

CREATE INDEX rfp_company ON public.rfp USING btree (company_id);

CREATE INDEX rfq_company ON public.rfq USING btree (company_id);

CREATE INDEX submittals_company ON public.submittals USING btree (company_id);

CREATE INDEX tasks_company ON public.tasks USING btree (company_id);

CREATE UNIQUE INDEX uq_company_users_member ON public.company_users USING btree (company_id, user_id);

CREATE UNIQUE INDEX uq_job_costing_project ON public.job_costing USING btree (project_id);

CREATE UNIQUE INDEX uq_project_per_proposal ON public.projects USING btree (proposal_id);

CREATE UNIQUE INDEX uq_proposal_per_estimate ON public.proposal_headers USING btree (estimate_id);

CREATE INDEX vendors_company ON public.vendors USING btree (company_id);

CREATE INDEX warranty_company ON public.warranty USING btree (company_id);

CREATE TRIGGER protect_company_billing
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_company_billing();

CREATE TRIGGER trg_estimate_line_calc
  BEFORE INSERT OR DELETE OR UPDATE ON public.estimate_lines
  FOR EACH ROW
  EXECUTE FUNCTION public.estimate_line_calc();

CREATE TRIGGER trg_void_approval
  AFTER INSERT OR DELETE OR UPDATE ON public.estimate_lines
  FOR EACH ROW
  EXECUTE FUNCTION public.void_approval_on_edit();

CREATE TRIGGER trg_material_cost
  BEFORE UPDATE ON public.material_catalog
  FOR EACH ROW
  EXECUTE FUNCTION public.track_material_cost();

CREATE TRIGGER trg_expense_rollup
  AFTER INSERT OR DELETE OR UPDATE ON public.project_expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_expense_rollup();

CREATE POLICY "alerts_select" ON "public"."alerts"
  FOR SELECT
  TO "authenticated"
  USING (((company_id = public.user_company_id()) AND (public.user_rank() >= min_rank) AND ((rule_key <> 'timecards.rejected'::text) OR (EXISTS ( SELECT 1
   FROM public.timecards t
  WHERE ((t.id = alerts.record_id) AND (t.user_id = auth.uid())))))));

CREATE POLICY "v1_office" ON "public"."assemblies"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "company_delete" ON "public"."commissioning"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."commissioning"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."commissioning"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."commissioning"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "v1_companies_read" ON "public"."companies"
  FOR SELECT
  TO PUBLIC
  USING ((id = public.current_company_id()));

CREATE POLICY "v1_companies_update" ON "public"."companies"
  FOR UPDATE
  TO PUBLIC
  USING (((id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text])))
  WITH CHECK ((id = public.current_company_id()));

CREATE POLICY "v1_members_manage" ON "public"."company_users"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text])))
  WITH
    CHECK
    (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text]) AND ((role <> 'owner'::text) OR
    public.has_company_role(ARRAY['owner'::text]))));

CREATE POLICY "v1_members_read" ON "public"."company_users"
  FOR SELECT
  TO PUBLIC
  USING ((company_id = public.current_company_id()));

CREATE POLICY "Allow authenticated inserts" ON "public"."crm"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (true);

CREATE POLICY "company_delete" ON "public"."crm"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."crm"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."crm"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."crm"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."daily_logs"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."daily_logs"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."daily_logs"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."daily_logs"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."documents"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."documents"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."documents"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."documents"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."drawings"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."drawings"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."drawings"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."drawings"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."employees"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."employees"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."employees"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."employees"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."equipment"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."equipment"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."equipment"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."equipment"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."estimate_items"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."estimate_items"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."estimate_items"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."estimate_items"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "v1_office" ON "public"."estimate_lines"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "v1_office" ON "public"."estimate_template_lines"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "company_delete" ON "public"."estimates"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."estimates"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."estimates"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."estimates"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."fleet"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."fleet"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."fleet"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."fleet"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."hiring"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."hiring"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."hiring"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."hiring"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."inspections"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."inspections"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."inspections"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."inspections"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."invoices"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."invoices"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."invoices"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."invoices"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "v1_office" ON "public"."job_costing"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "company_delete" ON "public"."maintenance"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."maintenance"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."maintenance"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."maintenance"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "material_price_book_write" ON "public"."material_price_book"
  FOR ALL
  TO "authenticated"
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "company_delete" ON "public"."payables"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."payables"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."payables"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."payables"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "v1_client_projects" ON "public"."projects"
  FOR SELECT
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['client'::text]) AND (customer_id = public.current_customer_id())));

CREATE POLICY "v1_projects_read" ON "public"."projects"
  FOR SELECT
  TO PUBLIC
  USING
    (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text, 'electrician'::text])));

CREATE POLICY "v1_projects_write" ON "public"."projects"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "v1_office" ON "public"."proposal_lines"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "v1_sig_read" ON "public"."proposal_signatures"
  FOR SELECT
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'client'::text])));

CREATE POLICY "company_delete" ON "public"."proposals"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."proposals"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."proposals"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."proposals"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "v1_office" ON "public"."purchase_order_lines"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "v1_office" ON "public"."purchase_orders"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

CREATE POLICY "company_delete" ON "public"."receivables"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."receivables"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."receivables"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."receivables"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."rfis"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."rfis"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."rfis"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."rfis"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."rfp"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."rfp"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."rfp"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."rfp"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."rfq"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."rfq"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."rfq"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."rfq"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."submittals"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."submittals"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."submittals"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."submittals"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."tasks"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."tasks"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."tasks"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."tasks"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "Users can manage their own timecards" ON "public"."timecards"
  FOR ALL
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

CREATE POLICY "tc_delete" ON "public"."timecards"
  FOR DELETE
  TO "authenticated"
  USING
    (((company_id = public.current_company_id()) AND (public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text]) OR ((user_id =
    auth.uid()) AND (approved_by IS NULL)))));

CREATE POLICY "tc_insert" ON "public"."timecards"
  FOR INSERT
  TO "authenticated"
  WITH
    CHECK
    (((company_id = public.current_company_id()) AND (public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text]) OR ((user_id =
    auth.uid()) AND (approved_by IS NULL)))));

CREATE POLICY "tc_update" ON "public"."timecards"
  FOR UPDATE
  TO "authenticated"
  USING
    (((company_id = public.current_company_id()) AND (public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text]) OR ((user_id =
    auth.uid()) AND (approved_by IS NULL)))))
  WITH
    CHECK
    (((company_id = public.current_company_id()) AND (public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text]) OR ((user_id =
    auth.uid()) AND (approved_by IS NULL)))));

CREATE POLICY "v1_tc_read" ON "public"."timecards"
  FOR SELECT
  TO PUBLIC
  USING
    (((company_id = public.current_company_id()) AND ((user_id = auth.uid()) OR public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text,
    'foreman'::text]))));

CREATE POLICY "company_delete" ON "public"."vendors"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."vendors"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."vendors"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."vendors"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_delete" ON "public"."warranty"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."warranty"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."warranty"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."warranty"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "diagnostic read" ON "public"."zz_data_api_probe"
  FOR SELECT
  TO "anon", "authenticated"
  USING (true);

CREATE POLICY "job_photos_delete" ON "storage"."objects"
  FOR DELETE
  TO "authenticated"
  USING (((bucket_id = 'job-photos'::text) AND ((storage.foldername(name))[1] = (public.current_company_id())::text)));

CREATE POLICY "job_photos_insert" ON "storage"."objects"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((bucket_id = 'job-photos'::text) AND ((storage.foldername(name))[1] = (public.current_company_id())::text)));

CREATE POLICY "job_photos_select" ON "storage"."objects"
  FOR SELECT
  TO "authenticated"
  USING (((bucket_id = 'job-photos'::text) AND ((storage.foldername(name))[1] = (public.current_company_id())::text)));

CREATE POLICY "takeoffs_company_rw" ON "storage"."objects"
  FOR ALL
  TO "authenticated"
  USING
    (((bucket_id = 'takeoffs'::text) AND ((storage.foldername(name))[1] = (public.current_company_id())::text) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text,
    'project_manager'::text])))
  WITH
    CHECK
    (((bucket_id = 'takeoffs'::text) AND ((storage.foldername(name))[1] = (public.current_company_id())::text) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text,
    'project_manager'::text])));

GRANT EXECUTE ON FUNCTION "public"."add_assembly_to_estimate"(uuid, uuid, numeric, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."add_assembly_to_estimate"(uuid, uuid, numeric, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."add_assembly_to_estimate"(uuid, uuid, numeric, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."add_assembly_to_estimate"(uuid, uuid, numeric, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."add_manual_timecard"(uuid, date, numeric, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."add_manual_timecard"(uuid, date, numeric, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."add_manual_timecard"(uuid, date, numeric, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."add_manual_timecard"(uuid, date, numeric, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."client_decide_proposal"(uuid, boolean, text, text, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."client_decide_proposal"(uuid, boolean, text, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."client_decide_proposal"(uuid, boolean, text, text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."client_decide_proposal"(uuid, boolean, text, text, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."client_select_options"(uuid, uuid[]) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."client_select_options"(uuid, uuid[]) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."client_select_options"(uuid, uuid[]) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."client_select_options"(uuid, uuid[]) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."clock_in"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."clock_in"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."clock_in"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."clock_in"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."clock_out"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."clock_out"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."clock_out"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."clock_out"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."company_can_write"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."company_can_write"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."company_can_write"() FROM "anon";

GRANT EXECUTE ON FUNCTION "public"."company_can_write"() TO "anon";

GRANT EXECUTE ON FUNCTION "public"."company_has_access"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."company_has_access"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."company_has_access"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."company_has_access"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."create_change_order"(uuid, text, text, numeric, numeric, numeric, numeric, numeric) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."create_change_order"(uuid, text, text, numeric, numeric, numeric, numeric, numeric) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_change_order"(uuid, text, text, numeric, numeric, numeric, numeric, numeric) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_change_order"(uuid, text, text, numeric, numeric, numeric, numeric, numeric) TO "service_role";

REVOKE ALL ON FUNCTION "public"."create_company"(text, text, text) FROM "anon";

GRANT EXECUTE ON FUNCTION "public"."create_company"(text, text, text) TO "anon";

GRANT EXECUTE ON FUNCTION "public"."create_estimate_for_customer"(uuid, text, text, numeric) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."create_estimate_for_customer"(uuid, text, text, numeric) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_estimate_for_customer"(uuid, text, text, numeric) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_estimate_for_customer"(uuid, text, text, numeric) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."create_estimate_from_template"(uuid, uuid, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."create_estimate_from_template"(uuid, uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_estimate_from_template"(uuid, uuid, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_estimate_from_template"(uuid, uuid, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."create_project_from_proposal"(uuid, date) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."create_project_from_proposal"(uuid, date) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_project_from_proposal"(uuid, date) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_project_from_proposal"(uuid, date) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."create_proposal_from_estimate"(uuid, text, integer) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."create_proposal_from_estimate"(uuid, text, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_proposal_from_estimate"(uuid, text, integer) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_proposal_from_estimate"(uuid, text, integer) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."current_company_id"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."current_company_id"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."current_company_id"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."current_company_id"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."current_company_role"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."current_company_role"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."current_company_role"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."current_company_role"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."current_customer_id"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."current_customer_id"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."current_customer_id"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."current_customer_id"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."decide_change_order"(uuid, boolean, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."decide_change_order"(uuid, boolean, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."decide_change_order"(uuid, boolean, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."decide_change_order"(uuid, boolean, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."duplicate_estimate"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."duplicate_estimate"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."duplicate_estimate"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."duplicate_estimate"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."estimate_line_calc"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."estimate_line_calc"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."estimate_line_calc"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."estimate_line_calc"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."estimate_needs_approval"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."estimate_needs_approval"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."estimate_needs_approval"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."estimate_needs_approval"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."estimate_totals"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."estimate_totals"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."estimate_totals"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."estimate_totals"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."generate_purchase_orders"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."generate_purchase_orders"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."generate_purchase_orders"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."generate_purchase_orders"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."has_company_role"(text[]) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."has_company_role"(text[]) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."has_company_role"(text[]) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."has_company_role"(text[]) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."mark_group_optional"(uuid, text, boolean) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."mark_group_optional"(uuid, text, boolean) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."mark_group_optional"(uuid, text, boolean) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."mark_group_optional"(uuid, text, boolean) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."next_number"(uuid, text, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."next_number"(uuid, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."next_number"(uuid, text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."next_number"(uuid, text, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."portal_company"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."portal_company"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."portal_company"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."portal_company"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."portal_company_name"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."portal_company_name"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."portal_company_name"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."portal_company_name"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."portal_proposal_lines"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."portal_proposal_lines"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."portal_proposal_lines"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."portal_proposal_lines"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."protect_company_billing"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."protect_company_billing"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."protect_company_billing"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."protect_company_billing"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."recalc_job_costing"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."recalc_job_costing"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."recalc_job_costing"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."recalc_job_costing"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."recalc_proposal"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."recalc_proposal"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."recalc_proposal"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."recalc_proposal"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."receive_purchase_order"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."receive_purchase_order"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."receive_purchase_order"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."receive_purchase_order"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."record_outcome"(uuid, text, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."record_outcome"(uuid, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."record_outcome"(uuid, text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."record_outcome"(uuid, text, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."reprice_estimate"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."reprice_estimate"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."reprice_estimate"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."reprice_estimate"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."request_estimate_approval"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."request_estimate_approval"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."request_estimate_approval"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."request_estimate_approval"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."review_estimate_approval"(uuid, boolean, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."review_estimate_approval"(uuid, boolean, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."review_estimate_approval"(uuid, boolean, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."review_estimate_approval"(uuid, boolean, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."review_timecard"(uuid, boolean) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."review_timecard"(uuid, boolean) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."review_timecard"(uuid, boolean) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."review_timecard"(uuid, boolean) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."save_estimate_as_template"(uuid, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."save_estimate_as_template"(uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."save_estimate_as_template"(uuid, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."save_estimate_as_template"(uuid, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."seed_starter_library"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."seed_starter_library"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."seed_starter_library"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."seed_starter_library"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."select_sub_quote"(uuid, numeric) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."select_sub_quote"(uuid, numeric) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."select_sub_quote"(uuid, numeric) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."select_sub_quote"(uuid, numeric) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."set_labour_factor"(uuid, numeric) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."set_labour_factor"(uuid, numeric) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_labour_factor"(uuid, numeric) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_labour_factor"(uuid, numeric) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."set_proposal_status"(uuid, text) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."set_proposal_status"(uuid, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_proposal_status"(uuid, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_proposal_status"(uuid, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."split_hours"(numeric, uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."split_hours"(numeric, uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."split_hours"(numeric, uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."split_hours"(numeric, uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."submit_timecard"(uuid) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."submit_timecard"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."submit_timecard"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."submit_timecard"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."track_material_cost"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."track_material_cost"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."track_material_cost"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."track_material_cost"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."trg_expense_rollup"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."trg_expense_rollup"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."trg_expense_rollup"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."trg_expense_rollup"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_company_id"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."user_company_id"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."user_company_id"() FROM "anon";

GRANT EXECUTE ON FUNCTION "public"."user_company_id"() TO "anon";

REVOKE ALL ON FUNCTION "public"."user_rank"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."user_rank"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."user_rank"() FROM "anon";

GRANT EXECUTE ON FUNCTION "public"."user_rank"() TO "anon";

GRANT EXECUTE ON FUNCTION "public"."void_approval_on_edit"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."void_approval_on_edit"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."void_approval_on_edit"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."void_approval_on_edit"() TO "service_role";

REVOKE ALL ON SEQUENCE "public"."estimates_id_seq" FROM "anon";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."estimates_id_seq" TO "anon";

REVOKE ALL ON SEQUENCE "public"."estimates_id_seq" FROM "authenticated";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."estimates_id_seq" TO "authenticated";

REVOKE ALL ON SEQUENCE "public"."estimates_id_seq" FROM "postgres";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."estimates_id_seq" TO "postgres";

REVOKE ALL ON SEQUENCE "public"."estimates_id_seq" FROM "service_role";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."estimates_id_seq" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ai_generate_proposal" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."ai_generate_proposal" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ai_generate_proposal" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."ai_generate_proposal" TO "service_role";

REVOKE ALL ON TABLE "public"."assemblies" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."assemblies" TO "anon";

REVOKE ALL ON TABLE "public"."assemblies" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."assemblies" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."assembly_items" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."assembly_items" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."assembly_items" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."assembly_items" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."asset-tracking" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."asset-tracking" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."asset-tracking" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."asset-tracking" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cable-testing" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."cable-testing" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cable-testing" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cable-testing" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."change-orders" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."change-orders" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."change-orders" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."change-orders" TO "service_role";

REVOKE ALL ON TABLE "public"."commissioning" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."commissioning" TO "anon";

REVOKE ALL ON TABLE "public"."companies" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."companies" TO "anon";

REVOKE ALL ON TABLE "public"."companies" FROM "authenticated";

REVOKE ALL ("address") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("address") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("approval_below_margin") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("approval_below_margin") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("approval_threshold") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("approval_threshold") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("company_name") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("company_name") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("default_labour_markup") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("default_labour_markup") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("default_material_markup") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("default_material_markup") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("default_terms") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("default_terms") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("email") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("email") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("licence_no") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("licence_no") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("logo_path") ON TABLE "public"."companies" FROM "authenticated";

GRANT SELECT ("logo_path"), UPDATE ("logo_path") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("phone") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("phone") ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ("target_margin_pct") ON TABLE "public"."companies" FROM "authenticated";

GRANT UPDATE ("target_margin_pct") ON TABLE "public"."companies" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."companies" TO "authenticated";

REVOKE ALL ON TABLE "public"."company_users" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_users" TO "anon";

REVOKE ALL ON TABLE "public"."company_users" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."company_users" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."crew-schedule" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."crew-schedule" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."crew-schedule" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."crew-schedule" TO "service_role";

REVOKE ALL ON TABLE "public"."crm" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."crm" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."customers" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."customers" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."customers" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."customers" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."daily-logs" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."daily-logs" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."daily-logs" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."daily-logs" TO "service_role";

REVOKE ALL ON TABLE "public"."daily_logs" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."daily_logs" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."defect-liability" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."defect-liability" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."defect-liability" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."defect-liability" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."doc_counters" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."doc_counters" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."doc_counters" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."doc_counters" TO "service_role";

REVOKE ALL ON TABLE "public"."documents" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."documents" TO "anon";

REVOKE ALL ON TABLE "public"."drawings" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."drawings" TO "anon";

REVOKE ALL ON TABLE "public"."employees" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."employees" TO "anon";

REVOKE ALL ON TABLE "public"."equipment" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."equipment" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."equipment-rentals" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."equipment-rentals" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."equipment-rentals" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."equipment-rentals" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_headers" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."estimate_headers" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_headers" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_headers" TO "service_role";

REVOKE ALL ON TABLE "public"."estimate_items" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_items" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_lines" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."estimate_lines" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_lines" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_lines" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_template_lines" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."estimate_template_lines" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_template_lines" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_template_lines" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_templates" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."estimate_templates" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_templates" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimate_templates" TO "service_role";

REVOKE ALL ON TABLE "public"."estimates" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."estimates" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."field-logs" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."field-logs" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."field-logs" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."field-logs" TO "service_role";

REVOKE ALL ON TABLE "public"."fleet" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."fleet" TO "anon";

REVOKE ALL ON TABLE "public"."hiring" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."hiring" TO "anon";

REVOKE ALL ON TABLE "public"."inspections" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."inspections" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."inventory" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."inventory" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."inventory" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."inventory" TO "service_role";

REVOKE ALL ON TABLE "public"."invoices" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."invoices" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job-costing" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."job-costing" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job-costing" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job-costing" TO "service_role";

REVOKE ALL ON TABLE "public"."job_costing" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job_costing" TO "anon";

REVOKE ALL ON TABLE "public"."job_costing" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job_costing" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."labour_rates" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."labour_rates" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."labour_rates" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."labour_rates" TO "service_role";

REVOKE ALL ON TABLE "public"."leads" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."leads" TO "anon";

REVOKE ALL ON TABLE "public"."leads" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."leads" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."loto-permits" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."loto-permits" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."loto-permits" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."loto-permits" TO "service_role";

REVOKE ALL ON TABLE "public"."maintenance" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."maintenance" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."material_catalog" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."material_catalog" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."material_catalog" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."material_catalog" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."non-conformance" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."non-conformance" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."non-conformance" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."non-conformance" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."organizations" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."organizations" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."organizations" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."organizations" TO "service_role";

REVOKE ALL ON TABLE "public"."payables" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."payables" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."progress-billing" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."progress-billing" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."progress-billing" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."progress-billing" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."project_change_orders" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."project_change_orders" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."project_change_orders" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."project_change_orders" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."project_expenses" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."project_expenses" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."project_expenses" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."project_expenses" TO "service_role";

REVOKE ALL ON TABLE "public"."projects" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."projects" TO "anon";

REVOKE ALL ON TABLE "public"."projects" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."projects" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_headers" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."proposal_headers" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_headers" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_headers" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_lines" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."proposal_lines" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_lines" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_lines" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_signatures" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."proposal_signatures" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_signatures" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_signatures" TO "service_role";

REVOKE ALL ON TABLE "public"."proposals" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposals" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."punch-list" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."punch-list" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."punch-list" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."punch-list" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase-orders" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."purchase-orders" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase-orders" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase-orders" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase_order_lines" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."purchase_order_lines" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase_order_lines" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase_order_lines" TO "service_role";

REVOKE ALL ON TABLE "public"."purchase_orders" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchase_orders" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchasing" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."purchasing" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchasing" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."purchasing" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."quality-control" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."quality-control" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."quality-control" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."quality-control" TO "service_role";

REVOKE ALL ON TABLE "public"."receivables" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."receivables" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."rfi" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."rfi" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."rfi" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."rfi" TO "service_role";

REVOKE ALL ON TABLE "public"."rfis" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."rfis" TO "anon";

REVOKE ALL ON TABLE "public"."rfp" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."rfp" TO "anon";

REVOKE ALL ON TABLE "public"."rfq" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."rfq" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."safety-logs" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."safety-logs" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."safety-logs" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."safety-logs" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."site-vault" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."site-vault" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."site-vault" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."site-vault" TO "service_role";

REVOKE ALL ON TABLE "public"."stripe_events" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."stripe_events" TO "anon";

REVOKE ALL ON TABLE "public"."stripe_events" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."stripe_events" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sub-compliance" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."sub-compliance" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sub-compliance" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sub-compliance" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sub_quotes" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."sub_quotes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sub_quotes" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sub_quotes" TO "service_role";

REVOKE ALL ON TABLE "public"."submittals" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."submittals" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tailgate-logs" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."tailgate-logs" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tailgate-logs" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tailgate-logs" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."takeoff_items" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."takeoff_items" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."takeoff_items" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."takeoff_items" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."takeoff_sheets" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."takeoff_sheets" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."takeoff_sheets" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."takeoff_sheets" TO "service_role";

REVOKE ALL ON TABLE "public"."tasks" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tasks" TO "anon";

REVOKE ALL ON TABLE "public"."timecards" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."timecards" TO "anon";

REVOKE ALL ON TABLE "public"."timecards" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."timecards" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tool-crib" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."tool-crib" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tool-crib" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."tool-crib" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vehicles" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."vehicles" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vehicles" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vehicles" TO "service_role";

REVOKE ALL ON TABLE "public"."vendors" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."vendors" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."warehouse-inventory" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."warehouse-inventory" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."warehouse-inventory" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."warehouse-inventory" TO "service_role";

REVOKE ALL ON TABLE "public"."warranty" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."warranty" TO "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."zz_data_api_probe" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."zz_data_api_probe" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."zz_data_api_probe" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."zz_data_api_probe" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job_costing_summary" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."job_costing_summary" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job_costing_summary" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."job_costing_summary" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."productivity_summary" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."productivity_summary" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."productivity_summary" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."productivity_summary" TO "service_role";

ALTER TABLE "public"."ai_generate_proposal"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."ai_generate_proposal"
  ADD CONSTRAINT "ai_generate_proposal_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX ai_generate_proposal_company ON public.ai_generate_proposal USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."ai_generate_proposal"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."ai_generate_proposal"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."ai_generate_proposal"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."ai_generate_proposal"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."assembly_items"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."assembly_items"
  ADD CONSTRAINT "assembly_items_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE POLICY "v1_office" ON "public"."assembly_items"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."asset-tracking"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."asset-tracking"
  ADD CONSTRAINT "asset-tracking_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX asset_tracking_company ON public."asset-tracking" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."asset-tracking"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."asset-tracking"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."asset-tracking"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."asset-tracking"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."cable-testing"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."cable-testing"
  ADD CONSTRAINT "cable-testing_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX cable_testing_company ON public."cable-testing" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."cable-testing"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."cable-testing"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."cable-testing"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."cable-testing"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."change-orders"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."change-orders"
  ADD CONSTRAINT "change-orders_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX change_orders_company ON public."change-orders" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."change-orders"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."change-orders"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."change-orders"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."change-orders"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."crew-schedule"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."crew-schedule"
  ADD CONSTRAINT "crew-schedule_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX crew_schedule_company ON public."crew-schedule" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."crew-schedule"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."crew-schedule"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."crew-schedule"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."crew-schedule"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."customers"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

CREATE INDEX idx_customers_company_109 ON public.customers USING btree (company_id);

CREATE POLICY "v1_client_customer" ON "public"."customers"
  FOR SELECT
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['client'::text]) AND (id = public.current_customer_id())));

CREATE POLICY "v1_office" ON "public"."customers"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."daily-logs"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."daily-logs"
  ADD CONSTRAINT "daily-logs_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX daily_logs_company ON public."daily-logs" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."daily-logs"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."daily-logs"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."daily-logs"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."daily-logs"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."defect-liability"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."defect-liability"
  ADD CONSTRAINT "defect-liability_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX defect_liability_company ON public."defect-liability" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."defect-liability"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."defect-liability"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."defect-liability"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."defect-liability"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."equipment-rentals"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."equipment-rentals"
  ADD CONSTRAINT "equipment-rentals_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX equipment_rentals_company ON public."equipment-rentals" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."equipment-rentals"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."equipment-rentals"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."equipment-rentals"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."equipment-rentals"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."estimate_headers"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

CREATE POLICY "v1_office" ON "public"."estimate_headers"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."estimate_templates"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."estimate_templates"
  ADD CONSTRAINT "estimate_templates_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE POLICY "v1_office" ON "public"."estimate_templates"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."field-logs"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."field-logs"
  ADD CONSTRAINT "field-logs_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX field_logs_company ON public."field-logs" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."field-logs"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."field-logs"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."field-logs"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."field-logs"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."inventory"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."inventory"
  ADD CONSTRAINT "inventory_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX inventory_company ON public.inventory USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."inventory"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."inventory"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."inventory"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."inventory"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."job-costing"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."job-costing"
  ADD CONSTRAINT "job-costing_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX job_costing_company ON public."job-costing" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."job-costing"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."job-costing"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."job-costing"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."job-costing"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."labour_rates"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

CREATE POLICY "v1_office" ON "public"."labour_rates"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."loto-permits"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."loto-permits"
  ADD CONSTRAINT "loto-permits_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX loto_permits_company ON public."loto-permits" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."loto-permits"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."loto-permits"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."loto-permits"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."loto-permits"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."material_catalog"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

CREATE INDEX idx_material_catalog_company ON public.material_catalog USING btree (company_id, category);

CREATE POLICY "v1_office" ON "public"."material_catalog"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."non-conformance"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."non-conformance"
  ADD CONSTRAINT "non-conformance_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX non_conformance_company ON public."non-conformance" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."non-conformance"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."non-conformance"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."non-conformance"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."non-conformance"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."progress-billing"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."progress-billing"
  ADD CONSTRAINT "progress-billing_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX progress_billing_company ON public."progress-billing" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."progress-billing"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."progress-billing"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."progress-billing"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."progress-billing"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."project_change_orders"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."project_change_orders"
  ADD CONSTRAINT "project_change_orders_company_id_co_number_key" UNIQUE (company_id, co_number);

ALTER TABLE "public"."project_change_orders"
  ADD CONSTRAINT "project_change_orders_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE POLICY "v1_office" ON "public"."project_change_orders"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."project_expenses"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

CREATE POLICY "v1_expenses_read" ON "public"."project_expenses"
  FOR SELECT
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text])));

CREATE POLICY "v1_expenses_write" ON "public"."project_expenses"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'foreman'::text])));

ALTER TABLE "public"."proposal_headers"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."proposal_headers"
  ADD CONSTRAINT "fk_proposal_headers_company" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE VIEW "public"."proposal_economics" WITH (security_invoker=true) AS  SELECT company_id,
    id AS proposal_id,
    proposal_number,
    status,
    subtotal,
    total,
    outcome_reason,
    created_at,
    COALESCE(( SELECT sum((l.quantity * l.unit_cost)) AS sum
           FROM public.proposal_lines l
          WHERE ((l.proposal_id = h.id) AND (NOT l.is_adder) AND ((NOT l.is_optional) OR l.selected))), (0)::numeric) AS cost,
        CASE
            WHEN (subtotal > (0)::numeric) THEN round((((subtotal - COALESCE(( SELECT sum((l.quantity * l.unit_cost)) AS sum
               FROM public.proposal_lines l
              WHERE ((l.proposal_id = h.id) AND (NOT l.is_adder) AND ((NOT l.is_optional) OR l.selected))), (0)::numeric)) / subtotal) * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS margin_pct
   FROM public.proposal_headers h;

CREATE VIEW "public"."win_loss_summary" WITH (security_invoker=true) AS  SELECT company_id,
    count(*) FILTER (WHERE (status = ANY (ARRAY['sent'::text, 'accepted'::text, 'declined'::text, 'expired'::text]))) AS bids,
    count(*) FILTER (WHERE (status = 'accepted'::text)) AS won,
    count(*) FILTER (WHERE (status = 'declined'::text)) AS lost,
    round(((100.0 * (count(*) FILTER (WHERE (status = 'accepted'::text)))::numeric) / (NULLIF(count(*) FILTER (WHERE (status = ANY (ARRAY['accepted'::text, 'declined'::text]))), 0))::numeric), 1) AS win_rate_pct,
    COALESCE(sum(subtotal) FILTER (WHERE (status = 'accepted'::text)), (0)::numeric) AS won_value,
    COALESCE(sum(subtotal) FILTER (WHERE (status = 'declined'::text)), (0)::numeric) AS lost_value,
    round(avg(margin_pct) FILTER (WHERE (status = 'accepted'::text)), 1) AS avg_margin_won,
    round(avg(margin_pct) FILTER (WHERE (status = 'declined'::text)), 1) AS avg_margin_lost
   FROM public.proposal_economics
  GROUP BY company_id;

CREATE POLICY "v1_client_proposals" ON "public"."proposal_headers"
  FOR SELECT
  TO PUBLIC
  USING
    (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['client'::text]) AND (customer_id = public.current_customer_id()) AND (status = ANY
    (ARRAY['sent'::text, 'accepted'::text, 'declined'::text, 'expired'::text]))));

CREATE POLICY "v1_office" ON "public"."proposal_headers"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_economics" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."proposal_economics" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_economics" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."proposal_economics" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."win_loss_summary" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."win_loss_summary" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."win_loss_summary" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."win_loss_summary" TO "service_role";

ALTER TABLE "public"."punch-list"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."punch-list"
  ADD CONSTRAINT "punch-list_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX punch_list_company ON public."punch-list" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."punch-list"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."punch-list"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."punch-list"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."punch-list"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."purchase-orders"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."purchase-orders"
  ADD CONSTRAINT "purchase-orders_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX purchase_orders_company ON public."purchase-orders" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."purchase-orders"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."purchase-orders"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."purchase-orders"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."purchase-orders"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."purchasing"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."purchasing"
  ADD CONSTRAINT "purchasing_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX purchasing_company ON public.purchasing USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."purchasing"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."purchasing"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."purchasing"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."purchasing"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."quality-control"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."quality-control"
  ADD CONSTRAINT "quality-control_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX quality_control_company ON public."quality-control" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."quality-control"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."quality-control"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."quality-control"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."quality-control"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."rfi"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."rfi"
  ADD CONSTRAINT "rfi_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX rfi_company ON public.rfi USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."rfi"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."rfi"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."rfi"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."rfi"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."safety-logs"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."safety-logs"
  ADD CONSTRAINT "safety-logs_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX safety_logs_company ON public."safety-logs" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."safety-logs"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."safety-logs"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."safety-logs"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."safety-logs"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."site-vault"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."site-vault"
  ADD CONSTRAINT "site-vault_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX site_vault_company ON public."site-vault" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."site-vault"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."site-vault"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."site-vault"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."site-vault"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."sub-compliance"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."sub-compliance"
  ADD CONSTRAINT "sub-compliance_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX sub_compliance_company ON public."sub-compliance" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."sub-compliance"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."sub-compliance"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."sub-compliance"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."sub-compliance"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."sub_quotes"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."sub_quotes"
  ADD CONSTRAINT "sub_quotes_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE POLICY "v1_office" ON "public"."sub_quotes"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."tailgate-logs"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."tailgate-logs"
  ADD CONSTRAINT "tailgate-logs_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX tailgate_logs_company ON public."tailgate-logs" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."tailgate-logs"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."tailgate-logs"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."tailgate-logs"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."tailgate-logs"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."takeoff_items"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."takeoff_items"
  ADD CONSTRAINT "takeoff_items_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE POLICY "v1_office" ON "public"."takeoff_items"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."takeoff_sheets"
  ADD COLUMN "company_id" uuid NOT NULL DEFAULT public.current_company_id();

ALTER TABLE "public"."takeoff_sheets"
  ADD CONSTRAINT "takeoff_sheets_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE POLICY "v1_office" ON "public"."takeoff_sheets"
  FOR ALL
  TO PUBLIC
  USING (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))
  WITH CHECK (((company_id = public.current_company_id()) AND public.has_company_role(ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])));

ALTER TABLE "public"."tool-crib"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."tool-crib"
  ADD CONSTRAINT "tool-crib_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX tool_crib_company ON public."tool-crib" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."tool-crib"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."tool-crib"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."tool-crib"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."tool-crib"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."vehicles"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."vehicles"
  ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX vehicles_company ON public.vehicles USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."vehicles"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."vehicles"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."vehicles"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."vehicles"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."warehouse-inventory"
  ADD COLUMN "company_id" uuid DEFAULT public.current_company_id();

ALTER TABLE "public"."warehouse-inventory"
  ADD CONSTRAINT "warehouse-inventory_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;

CREATE INDEX warehouse_inventory_company ON public."warehouse-inventory" USING btree (company_id);

CREATE POLICY "company_delete" ON "public"."warehouse-inventory"
  FOR DELETE
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_insert" ON "public"."warehouse-inventory"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY "company_select" ON "public"."warehouse-inventory"
  FOR SELECT
  TO "authenticated"
  USING ((company_id = public.current_company_id()));

CREATE POLICY "company_update" ON "public"."warehouse-inventory"
  FOR UPDATE
  TO "authenticated"
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

ALTER TABLE "public"."assemblies"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."commissioning"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."crm"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."daily_logs"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."documents"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."drawings"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."employees"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."equipment"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."estimate_items"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."estimates"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."fleet"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."hiring"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."inspections"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."invoices"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."maintenance"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."payables"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."projects"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."proposals"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."purchase_orders"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."receivables"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."rfis"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."rfp"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."rfq"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."submittals"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."tasks"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."timecards"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."vendors"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

ALTER TABLE "public"."warranty"
  ALTER COLUMN "company_id" SET DEFAULT public.current_company_id();

