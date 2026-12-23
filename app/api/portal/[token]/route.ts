import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/lib/api';
import { PortalDecision, isPortalToken } from '@/lib/portal';
import { answerPortal, portalIp } from '@/lib/portal-server';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

// The token in the URL is the credential: no cache, shared or otherwise, may
// keep a copy of this exchange, and the token must not ride along as a referrer.
const NO_STORE = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

function reply(response: NextResponse): NextResponse {
  for (const [name, value] of Object.entries(NO_STORE)) response.headers.set(name, value);
  return response;
}

// Public: no session. The client's answer to a shared proposal. The link's token is the only
// credential; lib/portal-server.ts rate-limits it, and the database decides everything else
// (the link exists, is open and unanswered, and the proposal is still Sent).
export async function POST(request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!isPortalToken(resolvedParams.token)) return reply(jsonError(404, 'This link is not valid.'));

  let body: unknown;
  try {
    // A drawn signature is the bulk of it: see MAX_SIGNATURE_LENGTH
    body = await readJson(request, 320_000);
  } catch (err) {
    return reply(jsonError(err instanceof RangeError ? 413 : 400, err instanceof RangeError ? 'That signature is too large. Clear it and sign again.' : 'Invalid request'));
  }
  const parsed = PortalDecision.safeParse(body);
  if (!parsed.success) return reply(jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request'));

  const result = await answerPortal(resolvedParams.token, parsed.data, portalIp(request.headers), request.headers.get('user-agent'));
  if (!result.ok) return reply(jsonError(result.status, result.error));
  return reply(NextResponse.json({ ok: true, decision: parsed.data.decision }));
}
