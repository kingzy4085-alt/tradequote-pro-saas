const fs = require('fs');
const os = require('os');
const path = require('path');
const { Resend } = require('resend');

const dryRun = process.argv.includes('--dry-run');
const apiKey = process.env.RESEND_API_KEY;
if (!apiKey && !dryRun) {
    console.error("ERROR: RESEND_API_KEY is not set in your environment variables!");
    process.exit(1);
}

const resend = apiKey ? new Resend(apiKey) : null;
const senderEmail = process.env.EMAIL_FROM || 'outreach@scopeiron.ca';
const replyToEmail = process.env.EMAIL_REPLY_TO || senderEmail;
const unsubscribeMailto = process.env.UNSUBSCRIBE_MAILTO || `mailto:${replyToEmail}?subject=unsubscribe`;
const unsubscribeUrl = process.env.UNSUBSCRIBE_URL || '';
const trackerFile =
    process.env.OUTREACH_TRACKER_PATH ||
    path.join(os.homedir(), 'Desktop', 'outreach_tracker.csv');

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
            const h = parseCsvLine(lines[0]).map(x => x.toLowerCase());
            const eIdx = h.indexOf('email') !== -1 ? h.indexOf('email') : 2;
            const stIdx = h.indexOf('status') !== -1 ? h.indexOf('status') : 3;
            const dsIdx = h.indexOf('delivery_status');
            for (const line of lines.slice(1)) {
                const c = parseCsvLine(line);
                const addr = (c[eIdx] || '').trim().toLowerCase();
                const st = (c[stIdx] || '').trim().toLowerCase();
                const ds = dsIdx !== -1 ? (c[dsIdx] || '').trim().toLowerCase() : '';
                if (addr && (st === 'bounced' || st === 'complained' || ds === 'bounced' || ds === 'complained')) sup.add(addr);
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

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, "Timestamp,Name,Email,Status\n", "utf8");
    }
    fs.appendFileSync(filePath, csvLine, "utf8");
}

async function runOutreach() {
    console.log(dryRun ? "=== STARTING OUTREACH ENGINE (DRY RUN) ===" : "=== STARTING AUTOMATED OUTREACH ENGINE ===");
    console.log(`Tracker path: ${trackerFile}`);

    const csvPath = path.join(__dirname, '../leads.csv');
    if (!fs.existsSync(csvPath)) {
        console.error("leads.csv not found!");
        return;
    }

    const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) {
        console.log("No lead rows found in leads.csv.");
        console.log("=== OUTREACH BATCH COMPLETE ===");
        return;
    }

    const suppressionFile = process.env.SUPPRESSION_PATH || path.join(__dirname, '../data/suppressed_recipients.txt');
    const suppressed = loadSuppressedEmails(suppressionFile, trackerFile);
    const alreadySent = loadAlreadySentEmails(trackerFile);
    const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase());
    const shopIdx = headers.indexOf('shopname') !== -1 ? headers.indexOf('shopname') : 0;
    const emailIdx = headers.indexOf('email') !== -1 ? headers.indexOf('email') : 1;
    const contactIdx = headers.indexOf('contactname');

    for (const line of lines.slice(1)) {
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

        if (dryRun) {
            console.log(`[DRY RUN] Would send pitch to ${shopName} (${email}) [Contact: ${contactName}]`);
            continue;
        }

        console.log(`Sending automated pitch to ${shopName} (${email})...`);

        try {
            const unsubscribeParts = [];
if (unsubscribeUrl) unsubscribeParts.push(`<${unsubscribeUrl}>`);
if (unsubscribeMailto) unsubscribeParts.push(`<${unsubscribeMailto}>`);

const headers = {};
if (unsubscribeParts.length > 0) {
  headers['List-Unsubscribe'] = unsubscribeParts.join(', ');
  if (unsubscribeUrl) {
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
}

const textBody = [
  `Hi ${contactName},`,
  '',
  `I know you're busy running ${shopName}, so I'll keep this brief.`,
  '',
  `As an electrician working in the trades, I got tired of coming off the tools after a long day only to spend hours wrestling with takeoffs, material markups, and job costing in spreadsheets.`,
  '',
  `That's why I built ScopeIron (https://scopeiron.ca) — a straightforward estimating and job-costing tool built specifically for trade contractors to price jobs accurately, send clean proposals, and track actual job costs without the admin headache.`,
  '',
  `Worth a quick look this week, or are you pretty happy with how you're quoting right now?`,
  '',
  `Best,`,
  `Kyle Ingalls`,
  `Founder, ScopeIron | Ingzys Automation`,
  `https://scopeiron.ca`,
  ``,
  `---`,
  `Sent by Kyle Ingalls | Ingzys Automation (ScopeIron) • 965 Grace Street, Moose Jaw, SK S6H 3B9 • https://scopeiron.ca`,
  `Don't want to hear from me again? Simply reply "unsubscribe" to this email and you'll be removed immediately.`
].join('\n');

const { data, error } = await resend.emails.send({
  from: senderEmail,
  replyTo: replyToEmail,
  to: [email],
  subject: `Quick question about quoting jobs at ${shopName}`,
  text: textBody,
  headers,
  open_tracking: false,
  click_tracking: false,
  html: `
    <p>Hi ${contactName},</p>
    <p>I know you're busy running ${shopName}, so I'll keep this brief.</p>
    <p>As an electrician working in the trades, I got tired of coming off the tools after a long day only to spend hours wrestling with takeoffs, material markups, and job costing in spreadsheets.</p>
    <p>That's why I built <strong>ScopeIron</strong> (<a href="https://scopeiron.ca">scopeiron.ca</a>)—a straightforward estimating and job-costing tool built specifically for trade contractors to price jobs accurately, send clean proposals, and track actual job costs without the admin headache.</p>
    <p>Worth a quick look this week, or are you pretty happy with how you're quoting right now?</p>
    <p>Best,<br>Kyle Ingalls<br>Founder, ScopeIron | Ingzys Automation<br><a href="https://scopeiron.ca">https://scopeiron.ca</a></p>
    <p style="font-size:11px;color:#666;margin-top:24px;border-top:1px solid #eee;padding-top:12px;">Sent by Kyle Ingalls | Ingzys Automation (ScopeIron) &bull; 965 Grace Street, Moose Jaw, SK S6H 3B9 &bull; <a href="https://scopeiron.ca">scopeiron.ca</a><br>Don't want to hear from me again? Simply reply "unsubscribe" to this email and you'll be removed immediately.</p>
  `
});

            if (error) {
                console.error(`Failed to send to ${email}:`, error);
            } else {
                console.log(`Successfully sent! Message ID: ${data.id}`);
                appendTrackerRow(trackerFile, shopName, email, 'Sent');
                alreadySent.add(email.toLowerCase());
            }
        } catch (err) {
            console.error(`Error sending to ${email}:`, err.message);
        }

        await new Promise(resolve => setTimeout(resolve, 2000));
    }

    console.log("=== OUTREACH BATCH COMPLETE ===");
}

runOutreach();

