'use client';

import { useTrackUse } from '@/lib/track';

/** Counts use of the calculator inside it. Shows nothing of its own. */
export default function TrackUse({ tool, className, children }: { tool: string; className?: string; children: React.ReactNode }) {
  const used = useTrackUse(tool);
  return <div className={className} onChange={used}>{children}</div>;
}
