// Which time zone a person's calendar is shown in. Used by the app and by the reminder function.
import { toWall, utcToWall } from './recurrence.ts';

export interface ZoneChoice {
  /** The person's standard zone; empty means the zone of the device. */
  tzHome?: string;
  /** The zone in use right now; empty means the standard zone. */
  tzNow?: string;
  /** From this day (2027-01-12) the standard zone applies again; empty means no automatic return. */
  tzUntil?: string;
}
/** The zone that applies at a moment. Null when only the device knows. */
export function zoneAt(z: ZoneChoice, utc: number): string | null {
  const home = z.tzHome || null;
  if (!z.tzNow || z.tzNow === home) return home;
  if (z.tzUntil && toWall(utcToWall(utc, z.tzNow)).slice(0, 10) >= z.tzUntil) return home;
  return z.tzNow;
}
