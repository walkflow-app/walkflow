// The messages of the training view: the alarms (connection lost, stop did not get through) and what goes with them. In a large
// window they sit in one column at the top middle that is always in view (training-layout.css); in the narrow layout they come
// above the page, which may be scrolled, so an alarm is scrolled into view there. Nothing here decides what is sent to the belt.

export interface AlarmHost {
  /** The alarm's element: shown while it is not hidden */
  alarm: { hidden: boolean | 'until-found' };
  /** Writes the alarm to the log */
  log(): void;
  /** Brings the alarm into view if it needs that */
  reveal(): void;
}

/** A Stop or Pause that did not get through although the treadmill is connected: the person has to stop the belt on the treadmill */
export function stopFailedHandler(host: AlarmHost): (failed: boolean) => void {
  return failed => {
    host.alarm.hidden = !failed;
    if (failed) { host.log(); host.reveal(); }
  };
}

/** The message column is fixed in the large layout: the alarm is in view without scrolling, and the page must not be moved */
export const needsScroll = (columnPosition: string | null): boolean => columnPosition !== 'fixed';

/** Scrolls an alarm into view in the narrow layout; in the large layout it only brings it to the top of its own column */
export function revealAlarm(el: HTMLElement): void {
  const column = el.closest<HTMLElement>('#messages');
  const position = column ? getComputedStyle(column).position : null;
  if (needsScroll(position)) el.scrollIntoView({ block: 'start' });
  else column?.scrollTo({ top: 0 });
}
