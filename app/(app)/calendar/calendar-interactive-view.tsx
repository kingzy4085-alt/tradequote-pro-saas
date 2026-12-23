'use client';

import { useCallback, useState } from 'react';
import CalendarView, { type CalendarViewProps } from './calendar-view';
import { CalendarInteractiveSheet } from './calendar-interactive-sheet';

/** The calendar plus the pull-up list for whichever day was picked. */
export default function CalendarInteractiveView(props: Omit<CalendarViewProps, 'onPickDay'>) {
  const [day, setDay] = useState<string | null>(null);
  const close = useCallback(() => setDay(null), []);
  return (
    <>
      <CalendarView {...props} onPickDay={setDay} />
      {day && <CalendarInteractiveSheet day={day} today={props.today} items={props.items} sources={props.sources} incomplete={props.incomplete} role={props.role} canWrite={props.canWrite} onClose={close} />}
    </>
  );
}
