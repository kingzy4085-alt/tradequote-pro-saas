const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// A preview unless asked plainly to send. Real sending also needs OUTREACH_ENABLED=true here and the site's kill switch on.
const dryRun = !process.argv.includes('--send') || process.argv.includes('--dry-run');
const outreachEnabled = (process.env.OUTREACH_ENABLED || '').trim().toLowerCase() === 'true';
const mailingAddress = (process.env.BUSINESS_MAILING_ADDRESS || '').trim();
const brevoKey = (process.env.BREVO_API_KEY || '').trim();
// Must be the value the live site signs with: its UNSUBSCRIBE_SECRET, or its CRON_SECRET if that isn't set
const unsubscribeSecret = (process.env.UNSUBSCRIBE_SECRET || '').trim();

if (!dryRun) {
    const missing = Object.entries({ BREVO_API_KEY: brevoKey, UNSUBSCRIBE_SECRET: unsubscribeSecret, BUSINESS_MAILING_ADDRESS: mailingAddress, 'OUTREACH_ENABLED=true': outreachEnabled }).filter(([, v]) => !v).map(([name]) => name);
    if (missing.length > 0) {
        console.error(`ERROR: not set in your environment variables: ${missing.join(', ')}. Nothing was sent.`);
        process.exit(1);
    }
}

const senderRaw = process.env.EMAIL_FROM || 'Kyle Ingalls <outreach@scopeiron.ca>';
const replyToEmail = process.env.EMAIL_REPLY_TO || 'hello@scopeiron.ca';
const unsubscribeMailto = process.env.UNSUBSCRIBE_MAILTO || `mailto:${replyToEmail}?subject=unsubscribe`;
const siteUrl = (process.env.OUTREACH_SITE_URL || 'https://scopeiron.ca').replace(/\/$/, '');
const n8nWebhookUrl = (process.env.N8N_OUTREACH_WEBHOOK_URL || '').trim();
const n8nSecret = (process.env.N8N_WEBHOOK_SECRET || '').trim();
const trackerFile =
    process.env.OUTREACH_TRACKER_PATH ||
    path.join(os.homedir(), 'Desktop', 'outreach_tracker.csv');
const suppressionFile = process.env.SUPPRESSION_PATH || path.join(__dirname, '../data/suppressed_recipients.txt');

function leadsPath() {
    const i = process.argv.indexOf('--leads');
    if (i === -1) return path.join(__dirname, '../leads.csv');
    if (!process.argv[i + 1]) {
        console.error('ERROR: --leads needs a file path.');
        process.exit(1);
    }
    return path.resolve(process.argv[i + 1]);
}

// Same link as unsubscribeUrl in lib/trial-emails.ts; tests/outreach.test.ts checks they match
function unsubscribeLink(email) {
    const address = email.toLowerCase();
    const token = crypto.createHmac('sha256', unsubscribeSecret).update(address).digest('base64url');
    return `${siteUrl}/api/email/unsubscribe?e=${encodeURIComponent(address)}&t=${token}`;
}

/** Throws unless the site gives a clear yes or no, so an outage never turns into an email to someone who opted out. */
async function hasOptedOut(link) {
    const res = await fetch(`${link}&status=1`, { signal: AbortSignal.timeout(15000) });
    const data = await res.json().catch(() => null);
    if (!res.ok || typeof data?.optedOut !== 'boolean') throw new Error(`opt-out check failed (HTTP ${res.status})`);
    if (data.sendingEnabled !== true) throw Object.assign(new Error('sending is switched off in outreach_settings'), { killSwitch: true });
    return data.optedOut;
}

// The same list as outreach/import-leads.cjs
const CONSENT_BASES = ['express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address'];

/** True if the row says why the email is allowed and is about their work, where and when the address was found, and that nobody asked not to be emailed. */
function hasConsentProof(headers, cols) {
    const value = (name) => (headers.includes(name) ? cols[headers.indexOf(name)] || '' : '').trim();
    const found = /^\d{4}-\d{2}-\d{2}$/.test(value('found_on')) ? Date.parse(value('found_on')) : NaN;
    // The same rules as lib/outreach.ts. A date that can't be read fails both comparisons
    const current = found <= Date.now() && (value('casl_basis') !== 'existing_business_relationship' || Date.now() - found <= 180 * 86400000);
    return current && CONSENT_BASES.includes(value('casl_basis')) && value('source') !== '' && value('relevance') !== '' && value('refusal_checked').toLowerCase() === 'yes';
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function parseSender(from) {
    const match = String(from).match(/^\s*(.+?)\s*<\s*([^>]+)\s*>\s*$/);
    if (match) return { name: match[1].replace(/^"|"$/g, '').trim(), email: match[2].trim() };
    return { email: String(from).trim() };
}

function parseCsvLine(line) {
    const fields = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            fields.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    fields.push(current.trim());
    return fields;
}

function loadAlreadySentEmails(filePath) {
    const sent = new Set();
    if (!fs.existsSync(filePath)) return sent;

    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) return sent;

    const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase());
    const emailIdx = headers.indexOf('email') !== -1 ? headers.indexOf('email') : 2;
    const statusIdx = headers.indexOf('status') !== -1 ? headers.indexOf('status') : 3;

    for (const line of lines.slice(1)) {
        const cols = parseCsvLine(line);
        const addr = (cols[emailIdx] || '').trim().toLowerCase();
        const status = (cols[statusIdx] || '').trim().toLowerCase();
        if (addr && status === 'sent') {
            sent.add(addr);
        }
    }
    return sent;
}

function loadSuppressedEmails(suppPath, trackerPath) {
    const sup = new Set();
    if (suppPath && fs.existsSync(suppPath)) {
        for (const raw of fs.readFileSync(suppPath, 'utf8').split(/\r?\n/)) {
            const v = raw.trim().toLowerCase();
            if (v && !v.startsWith('#') && v.includes('@')) sup.add(v);
        }
    }
    if (trackerPath && fs.existsSync(trackerPath)) {
        const lines = fs.readFileSync(trackerPath, 'utf8').split(/\r?\n/).filter(l => l.trim().length > 0);
        if (lines.length >= 2) {
            const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase());
            const emailIdx = headers.indexOf('email') !== -1 ? headers.indexOf('email') : 2;
            const statusIdx = headers.indexOf('status') !== -1 ? headers.indexOf('status') : 3;
            for (const line of lines.slice(1)) {
                const cols = parseCsvLine(line);
                const addr = (cols[emailIdx] || '').trim().toLowerCase();
                const status = (cols[statusIdx] || '').trim().toLowerCase();
                if (addr && (status === 'unsubscribed' || status === 'uncertain' || status === 'timeout')) {
                    sup.add(addr);
                }
            }
            const h = parseCsvLine(lines[0]).map(x => x.toLowerCase());
            const eIdx = h.indexOf('email') !== -1 ? h.indexOf('email') : 2;
            const stIdx = h.indexOf('status') !== -1 ? h.indexOf('status') : 3;
            const dsIdx = h.indexOf('delivery_status');
            for (const line of lines.slice(1)) {
                const c = parseCsvLine(line);
                const addr = (c[eIdx] || '').trim().toLowerCase();
                const st = (c[stIdx] || '').trim().toLowerCase();
                const ds = dsIdx !== -1 ? (c[dsIdx] || '').trim().toLowerCase() : '';
                if (addr && (st === 'bounced' || st === 'complained' || st === 'unsubscribed' || ds === 'bounced' || ds === 'complained')) sup.add(addr);
            }
        }
    }
    return sup;
}

function appendTrackerRow(filePath, shopName, email, status = 'Sent') {
    const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);
    const safeName = `"${String(shopName).replace(/"/g, '""')}"`;
    const safeEmail = `"${String(email).replace(/"/g, '""')}"`;
    const safeStatus = `"${String(status).replace(/"/g, '""')}"`;
    const csvLine = `${stamp},${safeName},${safeEmail},${safeStatus}\n`;

    fs.appendFileSync(filePath, csvLine, "utf8");
}

/** Creates the tracker if needed and throws if it can't be written, e.g. while it is open in Excel. */
function openTracker(filePath) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const fd = fs.openSync(filePath, 'a+');
    try {
        const { size } = fs.fstatSync(fd);
        if (size === 0) {
            fs.writeSync(fd, "Timestamp,Name,Email,Status\n");
        } else {
            const last = Buffer.alloc(1);
            fs.readSync(fd, last, 0, 1, size - 1);
            if (last[0] !== 10) fs.writeSync(fd, "\n");
        }
    } finally {
        fs.closeSync(fd);
    }
}

/** Keeps only the leads still to be sent. Swaps the file in one step, and leaves it alone if someone changed it meanwhile. */
function saveQueue(csvPath, original, header, remaining) {
    if (fs.readFileSync(csvPath, 'utf8') !== original) {
        console.warn('leads.csv changed during the run, so it was left as it is. The tracker stops repeat sends.');
        return;
    }
    const tmp = `${csvPath}.tmp`;
    fs.writeFileSync(tmp, `${[header, ...remaining].join('\n')}\n`, 'utf8');
    fs.renameSync(tmp, csvPath);
}

async function dispatchEmail({ to, subject, text, html, headers }) {
    const sender = parseSender(senderRaw);
    const replyTo = parseSender(replyToEmail);
    let res;
    try {
        res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': brevoKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({ sender, to: [{ email: to }], replyTo, subject, textContent: text, htmlContent: html, headers }),
            signal: AbortSignal.timeout(15000),
        });
    } catch (err) {
        const isTimeoutOrAbort = err?.name === 'TimeoutError' || err?.name === 'AbortError';
        const tagged = new Error(isTimeoutOrAbort ? `Brevo send timed out/aborted: ${err.message}` : `Brevo connection dropped: ${err.message}`);
        tagged.uncertainSend = true;
        throw tagged;
    }
    let data = {};
    try {
        data = await res.json();
    } catch (err) {
        if (res.ok) {
            const tagged = new Error(`Brevo returned HTTP ${res.status} but response body could not be read: ${err.message}`);
            tagged.uncertainSend = true;
            throw tagged;
        }
    }
    if (!res.ok) return { error: data.message || `Brevo HTTP ${res.status}` };
    return { data: { id: data.messageId || 'brevo-ok' } };
}

async function notifyN8nBatch(summary) {
    if (!n8nWebhookUrl || dryRun) return;
    const headers = { 'Content-Type': 'application/json' };
    if (n8nSecret) headers['X-ScopeIron-Webhook-Secret'] = n8nSecret;
    try {
        await fetch(n8nWebhookUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({ event: 'outreach.batch.completed', sent_at: new Date().toISOString(), ...summary }),
            signal: AbortSignal.timeout(5000),
        });
    } catch (err) {
        console.warn('n8n outreach webhook warning:', err.message);
    }
}

async function runOutreach() {
    console.log(dryRun ? "=== STARTING OUTREACH ENGINE (DRY RUN) ===" : "=== STARTING AUTOMATED OUTREACH ENGINE (BREVO) ===");
    console.log(`Tracker path: ${trackerFile}`);

    const csvPath = leadsPath();
    if (!fs.existsSync(csvPath)) {
        console.error(`${csvPath} not found!`);
        process.exit(1);
    }

    const original = fs.readFileSync(csvPath, 'utf8');
    const lines = original.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) {
        console.log("No lead rows found in leads.csv.");
        console.log("=== OUTREACH BATCH COMPLETE ===");
        return;
    }

    if (!dryRun) {
        try {
            openTracker(trackerFile);
        } catch (err) {
            console.error(`ERROR: cannot write to the tracker (${err.message}). Close it if it is open in Excel. Nothing was sent.`);
            process.exit(1);
        }
    }

    const suppressed = loadSuppressedEmails(suppressionFile, trackerFile);
    const alreadySent = loadAlreadySentEmails(trackerFile);
    const headersRow = parseCsvLine(lines[0]).map(h => h.toLowerCase());
    const shopIdx = headersRow.indexOf('shopname') !== -1 ? headersRow.indexOf('shopname') : 0;
    const emailIdx = headersRow.indexOf('email') !== -1 ? headersRow.indexOf('email') : 1;
    const contactIdx = headersRow.indexOf('contactname');

    let sentCount = 0;
    let failedCount = 0;
    let noConsent = 0;
    const remaining = [];
    let stopped = false;

    for (const line of lines.slice(1)) {
        if (stopped) {
            remaining.push(line);
            continue;
        }
        const cols = parseCsvLine(line);
        const shopName = cols[shopIdx] || 'your team';
        const email = (cols[emailIdx] || '').trim();
        const contactName = (contactIdx !== -1 && cols[contactIdx]) ? cols[contactIdx] : 'there';

        if (!email) continue;
        const normEmail = email.toLowerCase();
        if (suppressed.has(normEmail)) {
            console.log(`Skipping suppressed recipient: ${email}`);
            continue;
        }
        if (alreadySent.has(normEmail)) {
            console.log(`Skipping already-sent lead: ${email}`);
            continue;
        }

        if (!hasConsentProof(headersRow, cols)) {
            noConsent++;
            remaining.push(line);
            continue;
        }

        if (dryRun) {
            console.log(`[DRY RUN] Would send pitch to ${shopName} (${email}) [Contact: ${contactName}]`);
            continue;
        }

        console.log(`Sending automated pitch to ${shopName} (${email})...`);

        try {
            const unsubscribeUrl = unsubscribeLink(email);
            if (await hasOptedOut(unsubscribeUrl)) {
                console.log(`Skipping unsubscribed recipient: ${email}`);
                suppressed.add(normEmail);
                // Best effort: the site is asked again next time anyway
                try { appendTrackerRow(trackerFile, shopName, email, 'Unsubscribed'); } catch (err) { console.warn('Tracker warning:', err.message); }
                continue;
            }

            const mailHeaders = {
                'List-Unsubscribe': `<${unsubscribeUrl}>, <${unsubscribeMailto}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            };
            const shopHtml = escapeHtml(shopName);

            const ctaUrl = 'https://scopeiron.ca/welcome?utm_source=outreach&utm_medium=email&utm_campaign=cold_async';
            const textBody = [
                `Hi ${contactName},`,
                '',
                `I know you're busy running ${shopName}, so I'll keep this brief.`,
                '',
                `As an electrician working in the trades, I got tired of coming off the tools after a long day only to spend hours wrestling with takeoffs, material markups, and job costing in spreadsheets.`,
                '',
                `That's why I built ScopeIron (${ctaUrl}) — a straightforward estimating and job-costing tool built specifically for trade contractors to price jobs accurately, send clean proposals, and track actual job costs without the admin headache.`,
                '',
                `Worth a quick look this week, or are you pretty happy with how you're quoting right now?`,
                '',
                `Best,`,
                `Kyle Ingalls`,
                `Founder, ScopeIron | Ingzys Automation`,
                `https://scopeiron.ca`,
                ``,
                `---`,
                `Sent by Kyle Ingalls | Ingzys Automation (ScopeIron) • ${mailingAddress} • https://scopeiron.ca`,
                `Don't want to hear from me again? Unsubscribe: ${unsubscribeUrl} or just reply "unsubscribe".`
            ].join('\n');

            const { data, error } = await dispatchEmail({
                to: email,
                subject: `Quick question about quoting jobs at ${shopName}`,
                text: textBody,
                headers: mailHeaders,
                html: `
                    <p>Hi ${escapeHtml(contactName)},</p>
                    <p>I know you're busy running ${shopHtml}, so I'll keep this brief.</p>
                    <p>As an electrician working in the trades, I got tired of coming off the tools after a long day only to spend hours wrestling with takeoffs, material markups, and job costing in spreadsheets.</p>
                    <p>That's why I built <strong>ScopeIron</strong> (<a href="${ctaUrl}">scopeiron.ca</a>)—a straightforward estimating and job-costing tool built specifically for trade contractors to price jobs accurately, send clean proposals, and track actual job costs without the admin headache.</p>
                    <p>Worth a quick look this week, or are you pretty happy with how you're quoting right now?</p>
                    <p>Best,<br>Kyle Ingalls<br>Founder, ScopeIron | Ingzys Automation<br><a href="https://scopeiron.ca">https://scopeiron.ca</a></p>
                    <p style="font-size:11px;color:#666;margin-top:24px;border-top:1px solid #eee;padding-top:12px;">Sent by Kyle Ingalls | Ingzys Automation (ScopeIron) &bull; ${escapeHtml(mailingAddress)} &bull; <a href="https://scopeiron.ca">scopeiron.ca</a><br>Don't want to hear from me again? <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a> or just reply "unsubscribe".</p>
                `
            });

            if (error) {
                failedCount++;
                remaining.push(line);
                console.error(`Failed to send to ${email}:`, error);
            } else {
                sentCount++;
                alreadySent.add(normEmail);
                console.log(`Successfully sent! Message ID: ${data.id}`);
                try {
                    appendTrackerRow(trackerFile, shopName, email, 'Sent');
                } catch (err) {
                    stopped = true;
                    console.error(`ERROR: sent to ${email} but could not record it (${err.message}). Stopping; the rest stay queued.`);
                    // Both scripts skip suppressed addresses, so this one can't be emailed twice
                    fs.mkdirSync(path.dirname(suppressionFile), { recursive: true });
                    fs.appendFileSync(suppressionFile, `\n# sent, but the tracker could not be written\n${normEmail}\n`, 'utf8');
                }
            }
        } catch (err) {
            failedCount++;
            console.error(`Error sending to ${email}:`, err.message);
            if (err?.killSwitch) {
                stopped = true;
                remaining.push(line);
            } else if (err?.uncertainSend) {
                console.warn(`UNCERTAIN SEND for ${email}: holding out of active queue and recording Uncertain status. Check Brevo logs before re-queuing.`);
                alreadySent.add(normEmail);
                try {
                    appendTrackerRow(trackerFile, shopName, email, 'Uncertain');
                } catch (trackerErr) {
                    stopped = true;
                    console.error(`ERROR: uncertain send for ${email} could not be recorded in tracker (${trackerErr.message}). Stopping and suppressing.`);
                    fs.mkdirSync(path.dirname(suppressionFile), { recursive: true });
                    fs.appendFileSync(suppressionFile, `\n# uncertain send; tracker could not be written\n${normEmail}\n`, 'utf8');
                }
            } else if (!alreadySent.has(normEmail)) {
                remaining.push(line);
            }
        }

        if (!stopped) await new Promise(resolve => setTimeout(resolve, 2000));
    }

    if (noConsent) console.warn(`${noConsent} left in the queue: no proof of consent. Each row needs casl_basis, source and refusal_checked=yes (see outreach/README.md).`);
    if (!dryRun) saveQueue(csvPath, original, lines[0], remaining);
    await notifyN8nBatch({ provider: 'brevo', sent: sentCount, failed: failedCount });
    console.log(`=== OUTREACH BATCH COMPLETE (sent=${sentCount}, failed=${failedCount}, still queued=${dryRun ? lines.length - 1 : remaining.length}) ===`);
    if (failedCount > 0 || stopped) process.exitCode = 1;
}

runOutreach().catch((err) => {
    console.error('Outreach run failed:', err);
    process.exitCode = 1;
});
