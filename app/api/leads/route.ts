import { jsonError } from '@/lib/api';

export const dynamic = 'force-dynamic';

// No public lead capture or notification email until pricing, consent and the privacy notice are verified.
export async function POST(_request: Request) {
  return jsonError(503, 'Lead capture is temporarily unavailable while pricing, consent and privacy details are confirmed.');
}
