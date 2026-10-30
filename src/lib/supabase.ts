// Browser-side Supabase client. The anon key is safe to expose; row-level security
// in supabase/schema.sql is what protects the data.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.PUBLIC_SUPABASE_URL as string | undefined;
const key = import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(url && key);
export const supabase: SupabaseClient | null = configured ? createClient(url!, key!) : null;

export type WorkProfile = {
  id: string;
  user_id: string;
  name: string;
  headline: string;
  looking_for: string | null;
  skills: string | null;
  location: string | null;
  work_style: 'in-person' | 'hybrid' | 'remote' | 'any';
  contact_email: string | null;
  linkedin: string | null;
  github: string | null;
  website: string | null;
  visible: boolean;
  updated_at: string;
};

export function escapeHtml(s: string | null | undefined) {
  return (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function safeUrl(s: string | null | undefined) {
  if (!s) return null;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}
