'use client';

import { useEffect, useRef } from 'react';
import { ButtonLink } from '@/components/ui';
import { dayLabel, itemTiming, itemsOnDay, quickAdds, type CalendarItem, type CalendarSource } from '@/lib/calendar';
import type { Role } from '@/lib/roles';
import { ItemRow } from './calendar-view';

/** Everything on one day, pulled up from the bottom of the screen. */
export function CalendarInteractiveSheet({
  day,
  today,
  items,
  sources,
  incomplete,
  role,
  canWrite,
  onClose,
}: {
  day: string;
  today: string;
  items: CalendarItem[];
  sources: CalendarSource[];
  incomplete: boolean;
  role: Role;
  canWrite: boolean;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  // The keyboard moves into the list while it's open, stays there, and goes back to the day after
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return onClose();
      if (event.key !== 'Tab') return;
      const stops = [...(panel.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      from?.focus();
    };
  }, [onClose]);

  const byKey = new Map(sources.map((source) => [source.key, source]));
  const dayItems = itemsOnDay(items, day, today);
  const overdue = dayItems.filter((item) => itemTiming(item, byKey.get(item.source), today).kind === 'overdue').length;
  const adds = quickAdds(role, canWrite, day);

  return (
    <div role="dialog" aria-modal="true" aria-label={`Schedule for ${dayLabel(day)}`} className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70" onClick={onClose}>
      <div ref={panel} className="max-h-[85dvh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-slate-700 bg-slate-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <h2 className="text-lg font-semibold text-slate-100">
            {dayLabel(day)}
            {day === today ? ' · Today' : ''}
            {overdue > 0 && <span className="text-base text-red-300"> · {overdue} overdue</span>}
          </h2>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-lg border border-slate-700 bg-slate-800 px-4 py-1.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 lg:min-h-0"
          >
            Close
          </button>
        </div>
        {dayItems.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">{incomplete ? 'Nothing loaded for this day, but some modules could not be read.' : 'Nothing scheduled on this day.'}</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {dayItems.map((item) => (
              <li key={item.key}>
                <ItemRow item={item} source={byKey.get(item.source)} today={today} />
              </li>
            ))}
          </ul>
        )}
        {adds.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-4">
            {adds.map((add) => (
              <ButtonLink key={add.href} href={add.href} variant="secondary" size="sm">
                {add.label}
              </ButtonLink>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
