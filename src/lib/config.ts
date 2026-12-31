const e = import.meta.env;
export const SUPABASE_URL: string = (e.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
export const SUPABASE_KEY: string = e.VITE_SUPABASE_KEY ?? '';
export const GEOAPIFY_KEY: string = e.VITE_GEOAPIFY_KEY ?? '';
/** Map data for the preview of a place: the address of a TileJSON file with OpenMapTiles vector tiles. */
export const MAP_URL: string = e.VITE_MAP_URL || 'https://tiles.openfreemap.org/planet';
/** Without a Supabase project the app still works, on this device only. */
export const CLOUD = !!(SUPABASE_URL && SUPABASE_KEY);
