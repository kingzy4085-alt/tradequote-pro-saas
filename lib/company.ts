import { z } from 'zod';
import { PROVINCES } from './provinces';

// Control characters have no place on a letterhead, invoice or email header.
// Proposal terms are the one multi-line field, so they keep \n and \t.
const CONTROL = /[\u0000-\u001f\u007f]/;
const CONTROL_MULTILINE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const text = (max: number, multiline = false) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max)
      .refine((v) => !(multiline ? CONTROL_MULTILINE : CONTROL).test(v), 'Remove special characters')
      .nullable()
  ).optional();

/**
 * A plain decimal from the form or JSON. z.coerce.number() alone turns true, null,
 * [] and '0x10' into numbers, so a malformed request could silently rewrite a rate.
 * A blank form field still means "none" and saves as 0, as before.
 */
const decimal = (max: number, min = 0) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? 0 : v),
    z.union([
      z.number().finite().min(min, `Must be ${min} or more`).max(max, `Must be ${max} or less`),
      z.string().trim().regex(/^-?\d+(\.\d+)?$/, 'Enter a number').transform(Number)
        .pipe(z.number().finite().min(min, `Must be ${min} or more`).max(max, `Must be ${max} or less`)),
    ])
  ).optional();

const percent = (max: number) => decimal(max);

/**
 * GST/HST registration: the 9-digit business number, optionally with its RT
 * program account (RT0001), spaces or hyphens allowed. Anything else printed
 * as "GST/HST No." on an invoice is a typo waiting to confuse a customer.
 */
const TAX_NUMBER = /^\d{5}[ -]?\d{4}([ -]?RT[ -]?\d{4})?$/i;
const taxNumber = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(40)
    .regex(TAX_NUMBER, 'Enter the 9-digit GST/HST number, with RT0001 if you have it')
    .nullable()
).optional();

/** A dialable number: digits with the usual punctuation, 7 to 15 digits (ITU E.164 cap). */
const phone = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(40)
    .refine((v) => /^[+()\-.\s\d]+$/.test(v) && v.replace(/\D/g, '').length >= 7 && v.replace(/\D/g, '').length <= 15, 'Enter a valid phone number')
    .nullable()
).optional();

/** Fields an owner or admin can change on the company profile. Columns match the companies table grants. */
export const CompanyProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your company name').max(200)
      .refine((v) => !CONTROL.test(v), 'Remove special characters').optional(),
    province: z.enum(PROVINCES.map((p) => p.code) as [string, ...string[]]).optional(),
    contact: text(200),
    phone,
    email: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().email('Enter a valid email').max(320).nullable()).optional(),
    address: text(500),
    // GST/HST registration number, printed on invoices and other documents
    tax_number: taxNumber,
    default_markup: percent(1000),
    default_tax: percent(100),
    // $/hr for one default rate: $5,000/hr is already far past any crew rate and catches a slipped decimal
    default_labour_rate: decimal(5000),
    default_terms: text(10000, true),
    overtime_multiplier: decimal(10, 1),
    default_holdback_pct: percent(100),
    // Day 2 and day 5 reminders on emailed proposals. Read with remindersEnabled, not with the columns below.
    proposal_reminders: z.boolean().optional(),
  })
  .strip();

// default_markup and default_labour_rate aren't here: no signed-in user can read them directly. withCompanyRates adds them, for project managers and up.
export const COMPANY_PROFILE_COLUMNS = 'id, name, province, contact, phone, email, address, tax_number, default_tax, default_terms, overtime_multiplier, default_holdback_pct';
