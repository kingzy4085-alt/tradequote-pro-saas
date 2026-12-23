// Who may invite whom, and what state an invitation is in. Pure decisions, shared by the
// team API and the team screen so they cannot disagree. The database enforces the same
// rules again (set_member_role, invitations RLS); these guards exist so a person gets a
// plain refusal before an email is ever sent, and so an expired invitation is never
// shown as if it were still live. Nothing here sends anything.
import { ROLE_RANK, isRole, type Role } from './roles';

export const INVITABLE_ROLES = ['admin', 'project_manager', 'foreman', 'electrician'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const normalizeEmail = (value: unknown): string => String(value ?? '').trim().toLowerCase();

/** Why this invite must not be sent, or null when it may. `actorEmail` blocks inviting yourself. */
export function inviteRefusal(actor: { role: Role; email?: string | null }, target: { email: string; role: string }): string | null {
  if (ROLE_RANK[actor.role] < ROLE_RANK.admin) return 'Only owners and admins can invite people';
  if (!isRole(target.role) || target.role === 'owner') return 'That role cannot be invited. Ownership is not handed out by invitation.';
  if (target.role === 'admin' && actor.role !== 'owner') return 'Only the owner can invite admins';
  const email = normalizeEmail(target.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Enter a valid email address';
  if (actor.email && normalizeEmail(actor.email) === email) return 'That is your own email — you are already on the team';
  return null;
}

/** Why this role change must not happen, or null. Mirrors set_member_role in the database. */
export function roleChangeRefusal(
  actor: { role: Role; userId: string },
  target: { userId: string; role: string },
  nextRole: string,
): string | null {
  if (ROLE_RANK[actor.role] < ROLE_RANK.admin) return 'Only owners and admins can change roles';
  if (!isRole(nextRole) || nextRole === 'owner') return 'That role cannot be assigned here';
  if (target.userId === actor.userId) return 'You cannot change your own role';
  if (target.role === 'owner') return 'The owner’s role cannot be changed';
  if (nextRole === 'admin' && actor.role !== 'owner') return 'Only the owner can make admins';
  if (target.role === 'admin' && actor.role !== 'owner') return 'Only the owner can change an admin’s role';
  return null;
}

export type InvitationState = 'pending' | 'expired' | 'accepted';

/** An invitation past its expiry cannot be accepted, whatever the list calls it. */
export function invitationState(inv: { expires_at?: string | null; accepted_at?: string | null }, now: Date = new Date()): InvitationState {
  if (inv.accepted_at) return 'accepted';
  const expires = inv.expires_at ? Date.parse(inv.expires_at) : NaN;
  // An unreadable expiry is treated as expired: fail closed, invite again for a fresh one.
  return Number.isFinite(expires) && expires > now.getTime() ? 'pending' : 'expired';
}

/** Whole days an invitation has left, or null once it is no longer pending. */
export function invitationDaysLeft(inv: { expires_at?: string | null; accepted_at?: string | null }, now: Date = new Date()): number | null {
  if (invitationState(inv, now) !== 'pending') return null;
  return Math.max(0, Math.ceil((Date.parse(inv.expires_at!) - now.getTime()) / 86_400_000));
}

/** A pending invitation can be revoked and an expired one cleared away; an accepted one is history and stays. */
export const canRevokeInvitation = (inv: { expires_at?: string | null; accepted_at?: string | null }, now: Date = new Date()): boolean =>
  invitationState(inv, now) !== 'accepted';
