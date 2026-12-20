import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { companyKey, importableClients, isSampleTitle, phoneKey, previewClientImport } from '@/lib/client-import';
import { canRevokeInvitation, invitationDaysLeft, invitationState, inviteRefusal, roleChangeRefusal } from '@/lib/invite-guards';
import { getModuleTools, summarize, type ToolRow } from '@/lib/module-tools';

const TODAY = '2026-12-20';
const row = (extra: Record<string, unknown>): ToolRow =>
  ({ id: '1', title: 'Sample Co', status: '', notes: null, created_at: '2026-12-01', ...extra }) as ToolRow;

describe('client CSV import preview', () => {
  it('parses quoted cells, CRLF and a BOM, maps header aliases, ignores the rest by name', () => {
    const csv = '﻿Company,Contact Name,E-mail,Mobile,Location,Status,Internal Notes\r\n"Prairie Grain, Terminal","Smith, Jordan",Jordan@Example.ca,(306) 555-0100,"Plant ""A""",Active,do not import\r\n';
    const p = previewClientImport(csv);
    expect(p.fileError).toBeNull();
    expect(p.ready).toBe(1);
    expect(p.ignoredHeaders).toEqual(['Internal Notes']);
    expect(importableClients(p)).toEqual([
      { title: 'Prairie Grain, Terminal', status: 'Active Client', contact_person: 'Smith, Jordan', email: 'jordan@example.ca', phone: '(306) 555-0100', project_site: 'Plant "A"' },
    ]);
  });

  it('skips duplicates by email, phone format and legal suffix — in the file and against existing clients', () => {
    const csv = [
      'Client,Email,Phone',
      'Prairie Electric Ltd.,a@example.ca,306-555-0100',
      'Prairie Electric Inc,b@example.ca,306-555-0101',
      'Other Co,A@example.ca,306-555-0102',
      'Third Co,c@example.ca,+1 (306) 555-0100',
      'Existing Co,d@example.ca,306-555-0199',
    ].join('\n');
    const p = previewClientImport(csv, [{ title: 'Existing Co.', email: 'x@example.ca', phone: '3065550199' }]);
    expect(p.ready).toBe(1);
    expect(p.duplicates).toBe(4);
    expect(p.rows.slice(1).every((r) => r.reasons.join(' ').includes('Nothing was merged'))).toBe(true);
    expect(importableClients(p).map((c) => c.title)).toEqual(['Prairie Electric Ltd.']);
  });

  it('refuses sample rows, formula names, bad contacts and nameless rows; warns on unreachable', () => {
    const csv = ['Client,Email,Phone', 'Sample: Panel Change,,', '=HYPERLINK("x"),a@example.ca,', 'Bad Email,not-an-email,306-555-0100', ',a@example.ca,', 'Quiet Co,,'].join('\n');
    const p = previewClientImport(csv);
    expect(p.errors).toBe(4);
    expect(p.ready).toBe(1);
    expect(p.rows[4].warnings.join(' ')).toMatch(/nowhere to go/);
  });

  it('fails the whole file closed: no name column, unclosed quote, too many rows, empty', () => {
    expect(previewClientImport('Email\na@example.ca').fileError).toMatch(/No client name column/);
    expect(previewClientImport('Client\n"Unclosed').fileError).toMatch(/never closed/);
    expect(previewClientImport('').fileError).toMatch(/empty/);
    const many = 'Client\n' + Array.from({ length: 501 }, (_, i) => `Co ${i}`).join('\n');
    expect(previewClientImport(many).fileError).toMatch(/at most 500/);
    expect(importableClients(previewClientImport('Email\na@example.ca'))).toEqual([]);
  });

  it('keys normalize phone, company suffixes and sample titles', () => {
    expect(phoneKey('+1 (306) 555-0100')).toBe('3065550100');
    expect(phoneKey('123')).toBe('');
    expect(companyKey('Prairie Electric Ltd.')).toBe(companyKey('prairie electric'));
    expect(isSampleTitle('Sample: Panel Change')).toBe(true);
    expect(isSampleTitle('Sample Client')).toBe(true);
    expect(isSampleTitle('Sampler Farms')).toBe(false);
  });
});

describe('invite guards', () => {
  it('only owner/admin invite, only owner invites admins, owner role and self-invite refused', () => {
    expect(inviteRefusal({ role: 'foreman' }, { email: 'a@example.ca', role: 'electrician' })).toMatch(/Only owners and admins/);
    expect(inviteRefusal({ role: 'admin' }, { email: 'a@example.ca', role: 'admin' })).toMatch(/Only the owner/);
    expect(inviteRefusal({ role: 'owner' }, { email: 'a@example.ca', role: 'owner' })).toMatch(/cannot be invited/);
    expect(inviteRefusal({ role: 'owner', email: 'Me@Example.ca' }, { email: 'me@example.ca', role: 'foreman' })).toMatch(/your own email/);
    expect(inviteRefusal({ role: 'admin' }, { email: 'a@example.ca', role: 'electrician' })).toBeNull();
  });

  it('role changes mirror the database: no self, no owner, admin only by owner', () => {
    const admin = { role: 'admin' as const, userId: 'u1' };
    expect(roleChangeRefusal(admin, { userId: 'u1', role: 'admin' }, 'foreman')).toMatch(/your own/);
    expect(roleChangeRefusal(admin, { userId: 'u2', role: 'owner' }, 'foreman')).toMatch(/owner/);
    expect(roleChangeRefusal(admin, { userId: 'u2', role: 'foreman' }, 'admin')).toMatch(/Only the owner can make admins/);
    expect(roleChangeRefusal(admin, { userId: 'u2', role: 'admin' }, 'foreman')).toMatch(/change an admin/);
    expect(roleChangeRefusal({ role: 'owner', userId: 'u1' }, { userId: 'u2', role: 'admin' }, 'foreman')).toBeNull();
  });

  it('expiry is fail-closed and accepted invitations cannot be revoked', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    expect(invitationState({ expires_at: '2026-12-27T00:00:00Z' }, now)).toBe('pending');
    expect(invitationState({ expires_at: '2026-12-19T00:00:00Z' }, now)).toBe('expired');
    expect(invitationState({ expires_at: 'not-a-date' }, now)).toBe('expired');
    expect(invitationState({ expires_at: '2027-01-01T00:00:00Z', accepted_at: '2026-12-20T00:00:00Z' }, now)).toBe('accepted');
    expect(invitationDaysLeft({ expires_at: '2026-12-22T12:00:00Z' }, now)).toBe(2);
    expect(invitationDaysLeft({ expires_at: '2026-12-19T00:00:00Z' }, now)).toBeNull();
    expect(canRevokeInvitation({ expires_at: '2027-01-01T00:00:00Z' }, now)).toBe(true);
    expect(canRevokeInvitation({ accepted_at: '2026-12-20T00:00:00Z' }, now)).toBe(false);
  });
});

describe('people tools activation depth', () => {
  it('clients flag near-duplicates, sample rows and bouncing contact details', () => {
    const tools = getModuleTools('crm')!;
    const rows = [
      row({ title: 'Prairie Electric Ltd.', status: 'Active Client', email: 'bad', phone: '306-555-0100', contact_person: 'Ann', project_site: 'Plant' }),
      row({ id: '2', title: 'Prairie Electric Inc', status: 'Lead', phone: '+1 (306) 555-0100', contact_person: 'Bob', project_site: 'Plant' }),
      row({ id: '3', title: 'Sample: Panel Change', status: 'Lead', email: 's@example.ca', contact_person: 'Sam', project_site: 'Site' }),
    ];
    const text = summarize(tools, rows, TODAY).findings.map((f) => f.text).join(' ');
    expect(text).toMatch(/Same phone, written differently/);
    expect(text).toMatch(/suffix aside/);
    expect(text).toMatch(/sample client is still on the list/);
    expect(text).toMatch(/will bounce/);
    expect(tools.facts!(rows[2], TODAY).map((f) => f.text).join(' ')).toMatch(/Sample client/);
    expect(tools.check!({ title: 'Sample Client', email: 'nope', phone: '12' }, TODAY).join(' ')).toMatch(/sample client/);
    expect(tools.calculator!.run({ job: '0', jobs: '4', years: '5', margin: '20' }, TODAY)).toMatch(/more than zero/);
  });

  it('projects flag backwards dates, undated planning starts and open samples', () => {
    const tools = getModuleTools('projects')!;
    const rows = [
      row({ title: 'Backwards Job', status: 'Active', start_date: '2026-12-20', end_date: '2026-12-01', client_id: 'c1', site: 'Plant' }),
      row({ id: '2', title: 'Undated Plan', status: 'Planning', client_id: 'c1', site: 'Plant' }),
      row({ id: '3', title: 'Sample: Furnace', status: 'Planning', start_date: '2027-01-05', client_id: 'c1', site: 'Plant' }),
    ];
    const text = summarize(tools, rows, TODAY).findings.map((f) => f.text).join(' ');
    expect(text).toMatch(/ends before it starts|end before it starts/);
    expect(text).toMatch(/no start date/);
    expect(text).toMatch(/sample project is still open/);
    expect(tools.facts!(rows[0], TODAY).map((f) => f.text)).toContain('Ends before it starts');
  });
});

describe('activation wiring stays guarded', () => {
  const read = (path: string) => readFileSync(path, 'utf8');
  it('import API previews first, re-derives on confirm, and sends no email', () => {
    const api = read('app/api/clients/import/route.ts');
    expect(api).toContain('previewClientImport(csv, existing ?? [])');
    expect(api).toContain('importableClients(preview)');
    expect(api).not.toMatch(/inviteUserByEmail|sendMail|brevo/i);
  });
  it('team API refuses before sending and cannot revoke an accepted invitation', () => {
    const api = read('app/api/team/route.ts');
    expect(api.indexOf('inviteRefusal')).toBeLessThan(api.indexOf('inviteUserByEmail'));
    expect(api).toContain(".is('accepted_at', null).select('id')");
    expect(api).toContain('not both');
  });
  it('sample estimate creation is idempotent; a visitor quote still always creates', () => {
    const api = read('app/api/starter-estimate/route.ts');
    expect(api).toContain('if (sample)');
    expect(api).toContain('existing: true');
  });
});
