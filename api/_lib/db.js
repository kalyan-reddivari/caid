// Supabase access for the email functions. They use the project's *secret* key, which only lives in
// server environment variables (Vercel, or .env for `npm run dev`) and never reaches browsers. The
// database only lets this key call submit_application, submit_inquiry and set_email_status
// (supabase/schema.sql).
//   SUPABASE_SECRET_KEY   Supabase > Project Settings > API Keys > Secret keys (sb_secret_...)
//   SUPABASE_URL          optional; defaults to the CAID project
import { createClient } from '@supabase/supabase-js';

const DEFAULT_URL = 'https://uvrjktszjbefsypbomcr.supabase.co';
let client;

/** The server's Supabase client, or null when SUPABASE_SECRET_KEY is not set. */
export function database() {
  const key = process.env.SUPABASE_SECRET_KEY || '';
  if (!key) return null;
  client ||= createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

/** Calls a database function; returns its result, or null (and logs why) if it could not be saved. */
export async function saveRow(fn, args) {
  const db = database();
  if (!db) {
    console.error(`Not saved (${fn}): SUPABASE_SECRET_KEY is not set.`);
    return null;
  }
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${error.code || ''} ${error.message}`);
    return data;
  } catch (err) {
    console.error(`Not saved (${fn}):`, err.message || err);
    return null;
  }
}

/** Records whether the notification email went out: 'sent', 'failed' or 'off' (email not set up). */
export async function setEmailStatus(kind, id, status) {
  if (!id) return;
  await saveRow('set_email_status', { p_kind: kind, p_id: id, p_status: status });
}
