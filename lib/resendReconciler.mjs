import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";

const EVENT_MAP = {
  "email.delivered":        { deliveryStatus: "delivered",       acceptanceState: "accepted_remote_smtp", suppress: false },
  "email.bounced":          { deliveryStatus: "bounced",         acceptanceState: "rejected_bounce",      suppress: true  },
  "email.delivery_delayed": { deliveryStatus: "delivery_delayed",acceptanceState: "deferred_retry",       suppress: false },
  "email.complained":       { deliveryStatus: "complained",      acceptanceState: "spam_complaint",       suppress: true  }
};

export function verifySvixSignature({ rawBody, svixId, svixTimestamp, svixSignature, secret, toleranceSeconds = 300 }) {
  if (!secret || typeof secret !== "string") {
    return { ok: false, code: "missing_secret", error: "RESEND_WEBHOOK_SECRET is not set" };
  }
  if (!svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, code: "missing_svix_headers", error: "Missing svix-id, svix-timestamp, or svix-signature" };
  }

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > toleranceSeconds) {
    return { ok: false, code: "stale_timestamp", error: "Svix timestamp outside allowed replay window" };
  }

  const base64Secret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = Buffer.from(base64Secret, "base64");
  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expected = crypto.createHmac("sha256", key).update(signedPayload, "utf8").digest("base64");

  const candidates = String(svixSignature)
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1,"))
    .map((part) => part.slice(3));

  const expBuf = Buffer.from(expected, "utf8");
  const matched = candidates.some((sig) => {
    const sigBuf = Buffer.from(sig, "utf8");
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  });

  if (!matched) {
    return { ok: false, code: "invalid_signature", error: "Svix HMAC signature mismatch" };
  }
  return { ok: true, code: "verified" };
}

export function loadSuppressionSet(suppressionFile) {
  const set = new Set();
  if (suppressionFile && fs.existsSync(suppressionFile)) {
    for (const line of fs.readFileSync(suppressionFile, "utf8").split(/\r?\n/)) {
      const clean = line.trim().toLowerCase();
      if (clean && !clean.startsWith("#")) set.add(clean);
    }
  }
  return set;
}

export function recordSuppression(suppressionFile, key) {
  if (!suppressionFile || !key) return;
  const norm = String(key).trim().toLowerCase();
  const set = loadSuppressionSet(suppressionFile);
  if (!set.has(norm)) {
    fs.mkdirSync(path.dirname(suppressionFile), { recursive: true });
    fs.appendFileSync(suppressionFile, `${norm}\n`, "utf8");
  }
}

export async function checkDomainHygiene(email, { suppressionFile, trackerCsvPath } = {}) {
  const addr = String(email || "").trim().toLowerCase();
  const atIdx = addr.indexOf("@");
  if (atIdx <= 0 || atIdx === addr.length - 1) {
    return { allowed: false, reason: "invalid_email", domain: "" };
  }
  const domain = addr.slice(atIdx + 1);
  const suppressed = loadSuppressionSet(suppressionFile);

  if (suppressed.has(addr) || suppressed.has(domain)) {
    return { allowed: false, reason: "suppressed_history", domain };
  }

  if (trackerCsvPath && fs.existsSync(trackerCsvPath)) {
    const raw = fs.readFileSync(trackerCsvPath, "utf8");
    const lower = raw.toLowerCase();
    if (lower.includes(addr) && (lower.includes(",bounced,") || lower.includes(",complained,"))) {
      return { allowed: false, reason: "prior_bounce_or_complaint", domain };
    }
  }

  try {
    const records = await dns.resolveMx(domain);
    if (!Array.isArray(records) || records.length === 0) {
      return { allowed: false, reason: "no_mx_records", domain };
    }
    records.sort((a, b) => a.priority - b.priority);
    return { allowed: true, reason: "mx_ok", domain, mxHost: records[0].exchange };
  } catch (err) {
    return { allowed: false, reason: `mx_lookup_failed:${err.code || "err"}`, domain };
  }
}

export function reconcileWebhookEvent({ payloadObj, svixId, trackerCsvPath, leadsJsonPath, seenIdsPath, suppressionPath }) {
  const eventType = payloadObj?.type || "";
  const mapping = EVENT_MAP[eventType];
  if (!mapping) {
    return { ok: true, ignored: true, reason: `unmapped_event:${eventType}` };
  }

  fs.mkdirSync(path.dirname(seenIdsPath), { recursive: true });
  const existingSeen = fs.existsSync(seenIdsPath)
    ? new Set(fs.readFileSync(seenIdsPath, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    : new Set();

  if (svixId && existingSeen.has(svixId)) {
    return { ok: true, duplicate: true, svix_id: svixId, status: mapping.deliveryStatus };
  }

  const data = payloadObj?.data || {};
  const emailId = String(data.email_id || "").trim();
  const recipients = Array.isArray(data.to)
    ? data.to.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
    : [];
  const nowIso = new Date().toISOString();

  let updatedTrackerRows = 0;
  if (trackerCsvPath && fs.existsSync(trackerCsvPath)) {
    const lines = fs.readFileSync(trackerCsvPath, "utf8").split(/\r?\n/).filter((l) => l.length > 0);
    if (lines.length > 1) {
      const headers = lines[0].split(",").map((h) => h.trim());
      const emailIdx = headers.findIndex((h) => h.toLowerCase() === "email");
      const msgIdIdx = headers.findIndex((h) => ["email_id", "message_id", "resend_id"].includes(h.toLowerCase()));

      const ensureCol = (name) => {
        let idx = headers.indexOf(name);
        if (idx === -1) {
          headers.push(name);
          idx = headers.length - 1;
          for (let i = 1; i < lines.length; i++) lines[i] = `${lines[i]},`;
        }
        return idx;
      };

      const delivIdx = ensureCol("delivery_status");
      const acceptIdx = ensureCol("acceptance_state");
      const reconIdx = ensureCol("reconciled_at");
      const svixIdx = ensureCol("last_svix_id");

      lines[0] = headers.join(",");

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",");
        while (cols.length < headers.length) cols.push("");
        const rowEmail = emailIdx >= 0 ? String(cols[emailIdx] || "").trim().toLowerCase() : "";
        const rowMsgId = msgIdIdx >= 0 ? String(cols[msgIdIdx] || "").trim() : "";

        const emailMatch = rowEmail && recipients.includes(rowEmail);
        const idMatch = emailId && rowMsgId && rowMsgId === emailId;

        if (emailMatch || idMatch) {
          cols[delivIdx] = mapping.deliveryStatus;
          cols[acceptIdx] = mapping.acceptanceState;
          cols[reconIdx] = nowIso;
          cols[svixIdx] = svixId || "";
          lines[i] = cols.join(",");
          updatedTrackerRows++;
        }
      }

      fs.writeFileSync(trackerCsvPath, `${lines.join("\n")}\n`, "utf8");
    }
  }

  if (leadsJsonPath) {
    fs.mkdirSync(path.dirname(leadsJsonPath), { recursive: true });
    const leads = fs.existsSync(leadsJsonPath) ? JSON.parse(fs.readFileSync(leadsJsonPath, "utf8")) : {};
    for (const r of recipients) {
      const domain = r.split("@")[1] || "";
      leads[r] = {
        email: r,
        domain,
        last_event: eventType,
        delivery_status: mapping.deliveryStatus,
        acceptance_state: mapping.acceptanceState,
        last_email_id: emailId || leads[r]?.last_email_id || "",
        last_svix_id: svixId || "",
        updated_at: nowIso
      };
      if (mapping.suppress) {
        recordSuppression(suppressionPath, r);
        
      }
    }
    fs.writeFileSync(leadsJsonPath, JSON.stringify(leads, null, 2), "utf8");
  }

  if (svixId) {
    fs.appendFileSync(seenIdsPath, `${svixId}\n`, "utf8");
  }

  return {
    ok: true,
    duplicate: false,
    svix_id: svixId,
    event: eventType,
    status: mapping.deliveryStatus,
    acceptance_state: mapping.acceptanceState,
    updated_tracker_rows: updatedTrackerRows
  };
}
