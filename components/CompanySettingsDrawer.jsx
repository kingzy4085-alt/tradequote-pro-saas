"use client";

import React, { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

const DEFAULT_COMPANY_ID = "8a3e9a10-2dfe-4753-98f1-373ab4b25511";

/**
 * @param {{ companyId?: string, triggerLabel?: string, onSaved?: Function }} [props]
 */
export default function CompanySettingsDrawer({
  companyId = DEFAULT_COMPANY_ID,
  triggerLabel = "Company Settings",
  onSaved = undefined,
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  const [companyName, setCompanyName] = useState("ScopeIron Electric");
  const [defaultLabourRate, setDefaultLabourRate] = useState("0");
  const [defaultTax, setDefaultTax] = useState("5");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabase = useMemo(() => {
    if (!supabaseUrl || !supabaseAnonKey) return null;
    return createBrowserClient(supabaseUrl, supabaseAnonKey);
  }, [supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    if (!open) return;

    let active = true;

    async function loadCompany() {
      if (!supabase) {
        setError("Supabase browser configuration is missing.");
        return;
      }
      setLoading(true);
      setError(null);
      setStatusMessage(null);

      const { data, error: fetchError } = await supabase
        .from("companies")
        .select("id, name, default_labour_rate, default_tax")
        .eq("id", companyId)
        .single();

      if (!active) return;

      if (fetchError) {
        setError(fetchError.message || "Failed to load company settings.");
      } else if (data) {
        setCompanyName(data.name ?? "");
        setDefaultLabourRate(
          data.default_labour_rate !== null && data.default_labour_rate !== undefined
            ? String(data.default_labour_rate)
            : "0"
        );
        setDefaultTax(
          data.default_tax !== null && data.default_tax !== undefined
            ? String(data.default_tax)
            : "5"
        );
      }

      setLoading(false);
    }

    loadCompany();

    return () => {
      active = false;
    };
  }, [open, companyId, supabase]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMessage(null);

    const parsedRate = Number(defaultLabourRate);
    const parsedTax = Number(defaultTax);

    if (Number.isNaN(parsedRate) || parsedRate < 0) {
      setSaving(false);
      setError("Enter a valid non-negative default labour rate.");
      return;
    }

    if (Number.isNaN(parsedTax) || parsedTax < 0) {
      setSaving(false);
      setError("Enter a valid non-negative default tax percentage.");
      return;
    }

    if (!supabase) {
      setSaving(false);
      setError("Supabase browser configuration is missing.");
      return;
    }

    const { data, error: updateError } = await supabase
      .from("companies")
      .update({
        name: companyName.trim(),
        default_labour_rate: parsedRate,
        default_tax: parsedTax,
        updated_at: new Date().toISOString(),
      })
      .eq("id", companyId)
      .select("id, name, default_labour_rate, default_tax")
      .single();

    setSaving(false);

    if (updateError) {
      setError(updateError.message || "Failed to save company settings.");
      return;
    }

    setStatusMessage("Saved to company defaults.");

    if (typeof onSaved === "function") {
      onSaved({
        id: data.id,
        name: data.name,
        default_labour_rate: Number(data.default_labour_rate),
        default_tax: Number(data.default_tax),
      });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-amber-400/60 hover:bg-slate-800"
      >
        {triggerLabel}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Company Settings"
        >
          <div className="flex h-full w-full max-w-md flex-col justify-between border-l border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-2xl">
            <div className="space-y-6 overflow-y-auto pr-1">
              <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Company Settings</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Workspace ID: <span className="font-mono text-slate-300">{companyId}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Company Settings"
                  className="rounded-md border border-slate-800 px-2.5 py-1 text-sm text-slate-300 hover:bg-slate-900 hover:text-white"
                >
                  ✕
                </button>
              </div>

              {loading ? (
                <div className="py-10 text-sm text-slate-400">Loading company settings…</div>
              ) : (
                <form
                  id="command-center-company-settings-form"
                  onSubmit={handleSave}
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="cc-company-name"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Company Name
                    </label>
                    <input
                      id="cc-company-name"
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cc-default-labour-rate"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Default Labour Rate ($/hr)
                    </label>
                    <input
                      id="cc-default-labour-rate"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={defaultLabourRate}
                      onChange={(e) => setDefaultLabourRate(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cc-default-tax"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Default Tax (%)
                    </label>
                    <input
                      id="cc-default-tax"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={defaultTax}
                      onChange={(e) => setDefaultTax(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  {error && (
                    <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                      {error}
                    </div>
                  )}

                  {statusMessage && (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">
                      {statusMessage}
                    </div>
                  )}
                </form>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-900"
              >
                Close
              </button>
              <button
                type="submit"
                form="command-center-company-settings-form"
                disabled={saving || loading}
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save Settings"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}


