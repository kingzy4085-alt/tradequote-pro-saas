'use client';

import { useState } from 'react';
import CalendarView, { type CalendarViewProps } from './calendar-view';
import { CalendarInteractiveSheet } from './calendar-interactive-sheet';
import { dayLabel } from '@/lib/calendar';

export default function CalendarInteractiveView(props: CalendarViewProps) {
  const [selectedDay, setSelectedDay] = useState<string | null>(props.today);
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
        <div className="text-xs text-slate-300">
          Pull-up day view: <span className="font-semibold text-amber-400">{dayLabel(selectedDay ?? props.today)}</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Pick day for pull-up schedule"
            value={selectedDay ?? props.today}
            onChange={(e) => {
              if (e.target.value) setSelectedDay(e.target.value);
            }}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
          />
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="rounded-lg border border-amber-500/60 bg-amber-500/15 min-h-[48px] lg:min-h-0 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
          >
            Pull up schedule
          </button>
        </div>
      </div>

      <CalendarView {...props} />

      <CalendarInteractiveSheet
        items={props.items}
        sources={props.sources}
        selectedDay={sheetOpen ? (selectedDay ?? props.today) : null}
        onClose={() => setSheetOpen(false)}
      />
    </div>
  );
}