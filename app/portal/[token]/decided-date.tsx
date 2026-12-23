'use client';

import { useEffect, useState } from 'react';
import { formatLocalDate, formatValue } from '@/lib/format';

/**
 * The day the answer was recorded, in the reader's own time zone. decided_at is
 * a UTC timestamp; slicing its first ten characters showed tomorrow's date to a
 * Saskatchewan client who signed in the evening. The server renders that sliced
 * date first (it does not know the reader's zone), then the browser corrects it
 * to the local calendar day. The proposal's own dates are plain dates from the
 * database and need no such correction.
 */
export default function DecidedDate({ decidedAt }: { decidedAt: string }) {
  const [label, setLabel] = useState(() => formatValue('date', decidedAt.slice(0, 10)));
  useEffect(() => {
    setLabel(formatLocalDate(decidedAt));
  }, [decidedAt]);
  return <>{label}</>;
}
