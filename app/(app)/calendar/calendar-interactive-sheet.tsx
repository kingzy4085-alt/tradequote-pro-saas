'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { dayLabel, itemsOnDay, shortDay, type CalendarItem, type CalendarSource } from '@/lib/calendar';

export function CalendarInteractiveSheet({
  items,
  sources,
  selectedDay,
  onClose,
}: {
  items: CalendarItem[];
  sources: CalendarSource[];
  selectedDay: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!selectedDay) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDay, onClose]);

  if (!selectedDay) return null;

  const byKey = new Map(sources.map((source) => [source.key, source]));
  const dayItems = itemsOnDay(items, selectedDay);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Schedule for ${dayLabel(selectedDay)}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[78vh] overflow-y-auto rounded-t-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-700" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">Pull-Up Schedule</p>
            <h2 className="text-lg font-semibold text-slate-100">{dayLabel(selectedDay)}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800 min-h-[48px] lg:min-h-0 px-3 py-1.5 text-sm font-semibold text-slate-200 hover:bg-slate-700"
          >
            Pull down
          </button>
        </div>

        <div className="mt-4 space-y-2">
          {dayItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">Nothing scheduled on this day.</p>
          ) : (
            dayItems.map((item) => {
              const source = byKey.get(item.source);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className="block rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 hover:border-amber-500/60"
                >
                  <div className="text-xs font-semibold uppercase tracking-wide text-amber-400">
                    {source?.label ?? item.source}
                    {item.end !== item.start ? ` · ${shortDay(item.start)} to ${shortDay(item.end)}` : ''}
                  </div>
                  <div className="text-sm font-medium text-slate-100">{item.title}</div>
                  {item.status && <div className="text-xs text-slate-400">{item.status}</div>}
                </Link>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}