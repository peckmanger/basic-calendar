import type { Ev } from '../../supabase/functions/_shared/recurrence.ts';
export type { Ev, Occ } from '../../supabase/functions/_shared/recurrence.ts';

export interface Row { id: string; edited_at: string; deleted: boolean }
export interface Calendar extends Row {
  owner: string; owner_email: string; name: string; color: string;
  reminders: number[]; reminders_all_day: number[];
}
export interface Attachment extends Row { calendar_id: string; event_id: string; path: string; file_name: string; mime: string; size: number }
export interface Member { calendar_id: string; user_id: string; email: string; role: 'viewer' | 'editor' }
export interface CalSet { id: string; name: string; cals: string[] }
/** Whose appointments are copied from the Sauger app, and when that last worked. */
export interface SaugerLink { url: string; name: string; at: string; /** Clock times such as 09:00. */ start?: string; end?: string }
export interface Settings {
  lang: 'de' | 'en'; look: 'classic' | 'glass'; theme: 'auto' | 'light' | 'dark'; monthScroll: 'x' | 'y'; holidays: boolean; state: string; holidayColor: string; /** A flag beside the number instead of the name in the month view. */ holidayFlag: boolean; tzHome: string; tzMore: string[]; tzNow: string; tzUntil: string;
  hidden: string[]; muted: string[]; colors: Record<string, string>; sets: CalSet[]; sauger: SaugerLink | null;
  /** The calendar new events start in; empty means the one used last. */
  defCal: string;
  /** Reminders of events that have none of their own, in minutes before the start: with a time and all-day. Calendars that differ keep theirs. */
  remind: number[]; remindAll: number[];
  /** Events with a countdown, by the id of the event or its series. Each person chooses their own. */
  count: string[];
}
export interface SettingsRow extends Row { data: Partial<Settings> }
export interface Tables { calendars: Calendar; events: Ev; attachments: Attachment; settings: SettingsRow }
export type Table = keyof Tables;
