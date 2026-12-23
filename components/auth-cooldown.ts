'use client';

import { useEffect, useRef, useState } from 'react';
import { RESEND_COOLDOWN_SECONDS, cooldownRemaining } from '@/lib/auth-flow';

/**
 * Honest client-side pause between email-send requests. `start()` begins the
 * countdown after a send the server accepted (or a rate-limit wait it named);
 * the button label shows the seconds left instead of silently swallowing
 * clicks or letting people hammer the endpoint into a server rate limit.
 */
export function useResendCooldown() {
  const [remaining, setRemaining] = useState(0);
  const until = useRef(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setInterval(() => setRemaining(cooldownRemaining(until.current, Date.now())), 500);
    return () => clearInterval(timer);
  }, [remaining > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    remaining,
    cooling: remaining > 0,
    start(seconds: number = RESEND_COOLDOWN_SECONDS) {
      until.current = Date.now() + seconds * 1000;
      setRemaining(seconds);
    },
  };
}
