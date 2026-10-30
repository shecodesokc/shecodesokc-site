import type { Session, SupabaseClient } from '@supabase/supabase-js';

const fields = ['name', 'headline', 'looking_for', 'skills', 'location', 'work_style', 'contact_email', 'linkedin', 'github', 'website'] as const;
const workStyles = new Set(['any', 'in-person', 'hybrid', 'remote']);

type Options = {
  client: SupabaseClient | null;
  root?: Pick<Document, 'getElementById'>;
  origin?: string;
  confirmDelete?: (message: string) => boolean;
  schedule?: (callback: () => void) => void;
};

/** Own one editor's lifecycle. Injected dependencies keep tests offline. */
export function initProfileEditor({
  client,
  root = document,
  origin = location.origin,
  confirmDelete = (message) => window.confirm(message),
  schedule = (callback) => { setTimeout(callback, 0); },
}: Options) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
    const element = root.getElementById(id);
    if (!element) throw new Error(`Missing profile element: ${id}`);
    return element as T;
  };
  const show = (id: string) => $(id).classList.remove('hidden');
  const hide = (id: string) => $(id).classList.add('hidden');
  const status = (id: string, message: string, kind: 'ok' | 'error' | '' = '') => {
    const element = $(id);
    element.textContent = message;
    element.classList.remove('hidden', 'ok', 'error');
    if (kind) element.classList.add(kind);
  };
  const clearStatus = (id: string) => { $(id).textContent = ''; hide(id); };
  const listeners: Array<[HTMLElement, string, EventListener]> = [];
  const listen = (id: string, event: string, handler: EventListener) => {
    const element = $(id);
    element.addEventListener(event, handler);
    listeners.push([element, event, handler]);
  };

  let destroyed = false;
  let generation = 0;
  let session: Session | null = null;
  let activeUser: string | null | undefined;
  let loadedUser: string | null = null;
  let busy = false;
  let signingIn = false;
  let signingOut = false;
  let authObserved = false;
  let unsubscribe = () => {};

  const current = (version: number, userId: string | null) =>
    !destroyed && generation === version && activeUser === userId;
  const setBusy = (value: boolean) => {
    busy = value;
    $<HTMLFieldSetElement>('profile-fields').disabled = value || loadedUser !== activeUser || !activeUser;
  };
  const resetFields = () => {
    for (const field of fields) $<HTMLInputElement>(field).value = field === 'work_style' ? 'any' : '';
    $<HTMLInputElement>('visible').checked = true;
    hide('delete');
  };

  async function loadProfile(expectedSession: Session, version: number) {
    const userId = expectedSession.user.id;
    if (!client || !current(version, userId)) return;
    loadedUser = null;
    setBusy(true);
    hide('retry-profile');
    status('profile-status', 'Loading your profile…');
    try {
      const { data, error } = await client.from('work_profiles').select('*').eq('user_id', userId).maybeSingle();
      if (!current(version, userId)) return;
      if (error) throw error;
      resetFields();
      if (data) {
        for (const field of fields) $<HTMLInputElement>(field).value = data[field] ?? (field === 'work_style' ? 'any' : '');
        if (!workStyles.has($<HTMLSelectElement>('work_style').value)) $<HTMLSelectElement>('work_style').value = 'any';
        $<HTMLInputElement>('visible').checked = Boolean(data.visible);
        show('delete');
      } else {
        $<HTMLInputElement>('name').value = expectedSession.user.user_metadata?.full_name ?? '';
      }
      loadedUser = userId;
      clearStatus('profile-status');
    } catch {
      if (!current(version, userId)) return;
      status('profile-status', "Couldn't load your profile. Try again before making changes.", 'error');
      show('retry-profile');
    } finally {
      if (current(version, userId)) setBusy(false);
    }
  }

  // This must stay synchronous: Supabase holds an auth lock while callbacks run.
  function updateSession(next: Session | null) {
    if (destroyed) return;
    session = next;
    const userId = next?.user.id ?? null;
    // Token refreshes and focus events must not wipe unsaved edits.
    if (activeUser === userId) return;
    activeUser = userId;
    const version = ++generation;
    loadedUser = null;
    signingIn = false;
    signingOut = false;
    $<HTMLButtonElement>('signin-submit').disabled = false;
    $<HTMLButtonElement>('signout').disabled = false;
    $<HTMLInputElement>('signin-email').value = '';
    resetFields();
    clearStatus('signin-status');
    clearStatus('profile-status');
    hide('retry-profile');
    $('who').textContent = next?.user.email ?? '';
    setBusy(false);
    if (!next) {
      hide('profile');
      show('signin');
      return;
    }
    hide('signin');
    show('profile');
    status('profile-status', 'Loading your profile…');
    // No SDK call or returned Promise inside onAuthStateChange.
    schedule(() => { void loadProfile(next, version); });
  }

  const destroy = () => {
    destroyed = true;
    generation++;
    unsubscribe();
    for (const [element, event, handler] of listeners) element.removeEventListener(event, handler);
  };

  if (!client) {
    hide('signin');
    hide('profile');
    show('not-configured');
    return { ready: Promise.resolve(), destroy };
  }
  hide('not-configured');
  const sb = client;

  listen('retry-profile', 'click', () => {
    if (!session || busy || destroyed) return;
    const version = ++generation;
    void loadProfile(session, version);
  });

  listen('signin', 'submit', async (event) => {
    event.preventDefault();
    if (signingIn || session || destroyed) return;
    const email = $<HTMLInputElement>('signin-email').value.trim();
    if (!email) return;
    const version = generation;
    signingIn = true;
    $<HTMLButtonElement>('signin-submit').disabled = true;
    clearStatus('signin-status');
    try {
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${origin}/work/me` } });
      if (error) throw error;
      if (current(version, null)) status('signin-status', `Check ${email} for a sign-in link. It may take a minute to arrive.`, 'ok');
    } catch {
      if (current(version, null)) status('signin-status', "Couldn't send the sign-in link. Please try again.", 'error');
    } finally {
      if (current(version, null)) {
        signingIn = false;
        $<HTMLButtonElement>('signin-submit').disabled = false;
      }
    }
  });

  listen('signout', 'click', async () => {
    if (signingOut || destroyed) return;
    const version = generation;
    const userId = activeUser ?? null;
    signingOut = true;
    $<HTMLButtonElement>('signout').disabled = true;
    try {
      const { error } = await sb.auth.signOut();
      if (error) throw error;
      if (current(version, userId)) updateSession(null);
    } catch {
      if (current(version, userId)) status('profile-status', "Couldn't sign out. Please try again.", 'error');
    } finally {
      if (current(version, userId)) {
        signingOut = false;
        $<HTMLButtonElement>('signout').disabled = false;
      }
    }
  });

  listen('profile', 'submit', async (event) => {
    event.preventDefault();
    if (!session || busy || signingOut || loadedUser !== session.user.id || destroyed) return;
    const userId = session.user.id;
    const version = generation;
    const row: Record<string, unknown> = { user_id: userId, visible: $<HTMLInputElement>('visible').checked };
    for (const field of fields) row[field] = $<HTMLInputElement>(field).value.trim() || null;
    if (!row.name || !row.headline) {
      status('profile-status', 'Add your name and headline before saving.', 'error');
      return;
    }
    if (!workStyles.has(String(row.work_style))) row.work_style = 'any';
    setBusy(true);
    try {
      const { error } = await sb.from('work_profiles').upsert(row, { onConflict: 'user_id' });
      if (error) throw error;
      if (!current(version, userId)) return;
      status('profile-status', row.visible ? 'Saved. Your profile is live on the list.' : 'Saved. Your profile is hidden from the list.', 'ok');
      show('delete');
    } catch {
      if (current(version, userId)) status('profile-status', "Couldn't save your profile. Please try again.", 'error');
    } finally {
      if (current(version, userId)) setBusy(false);
    }
  });

  listen('delete', 'click', async () => {
    if (!session || busy || signingOut || loadedUser !== session.user.id || destroyed) return;
    if (!confirmDelete('Delete your profile? This removes it completely.')) return;
    const userId = session.user.id;
    const version = generation;
    setBusy(true);
    try {
      const { error } = await sb.from('work_profiles').delete().eq('user_id', userId);
      if (error) throw error;
      if (!current(version, userId)) return;
      resetFields();
      status('profile-status', 'Deleted. You can add a new profile any time.', 'ok');
    } catch {
      if (current(version, userId)) status('profile-status', "Couldn't delete your profile. Please try again.", 'error');
    } finally {
      if (current(version, userId)) setBusy(false);
    }
  });

  const { data: { subscription } } = sb.auth.onAuthStateChange((_event, next) => {
    authObserved = true;
    updateSession(next);
  });
  unsubscribe = () => subscription.unsubscribe();

  const ready = (async () => {
    try {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      if (!authObserved && !destroyed) updateSession(data.session);
    } catch {
      if (!authObserved && !destroyed) {
        updateSession(null);
        status('signin-status', "Couldn't check your sign-in. Refresh the page to try again.", 'error');
      }
    }
  })();
  return { ready, destroy };
}
