const e = import.meta.env;
export const SUPABASE_URL: string = (e.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
export const SUPABASE_KEY: string = e.VITE_SUPABASE_KEY ?? '';
export const GEOAPIFY_KEY: string = e.VITE_GEOAPIFY_KEY ?? '';
/** Map pictures for the preview of a place. The standard OpenStreetMap server is fine for a few people; another one can be set here. */
export const TILE_URL: string = e.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/** Without a Supabase project the app still works, on this device only. */
export const CLOUD = !!(SUPABASE_URL && SUPABASE_KEY);
