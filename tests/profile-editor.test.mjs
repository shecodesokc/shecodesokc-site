import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { initProfileEditor } from '../src/lib/profile-editor.ts';

const fieldIds = ['name', 'headline', 'looking_for', 'skills', 'location', 'work_style', 'contact_email', 'linkedin', 'github', 'website'];
const elementIds = ['not-configured', 'signin', 'signin-email', 'signin-status', 'signin-submit', 'profile', 'profile-fields', 'who', ...fieldIds, 'visible', 'save', 'delete', 'signout', 'profile-status', 'retry-profile'];
const initiallyHidden = new Set(['not-configured', 'signin', 'signin-status', 'profile', 'profile-status', 'retry-profile']);

class FakeElement {
  constructor(id) {
    this.id = id;
    this.value = id === 'work_style' ? 'any' : '';
    this.checked = id === 'visible';
    this.disabled = id === 'profile-fields';
    this.textContent = '';
    this.classes = new Set(initiallyHidden.has(id) ? ['hidden'] : []);
    this.listeners = new Map();
    this.attributes = new Map();
    this.classList = {
      add: (...names) => names.forEach((name) => this.classes.add(name)),
      remove: (...names) => names.forEach((name) => this.classes.delete(name)),
      contains: (name) => this.classes.has(name),
    };
  }
  get className() { return [...this.classes].join(' '); }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
  }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }
  dispatch(type) {
    const event = { type, target: this, preventDefault() {} };
    return Promise.all([...this.listeners.get(type) ?? []].map((fn) => fn(event)));
  }
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function session(id = 'a') {
  return { user: { id, email: `${id}@example.test`, user_metadata: { full_name: `Member ${id}` } } };
}

function profile(id = 'a', overrides = {}) {
  return {
    id: `profile-${id}`, user_id: id, name: `Name ${id}`, headline: `Headline ${id}`,
    looking_for: 'A new role', skills: 'JavaScript', location: 'Oklahoma City',
    work_style: 'remote', contact_email: `${id}@example.test`, linkedin: 'https://example.test/in/member',
    github: 'https://example.test/member', website: 'https://example.test', visible: false,
    ...overrides,
  };
}

function harness(options = {}) {
  const elements = Object.fromEntries(elementIds.map((id) => [id, new FakeElement(id)]));
  const tasks = [];
  const calls = { sessions: 0, loads: [], upserts: [], deletes: [], signins: [], signouts: 0, unsubscribed: 0 };
  const state = {
    session: options.session === undefined ? session() : options.session,
    load: options.load ?? (async () => ({ data: options.profile ?? null, error: null })),
    save: async () => ({ error: null }),
    remove: async () => ({ error: null }),
    signin: async () => ({ error: null }),
    signout: async () => ({ error: null }),
    getSession: null,
    confirm: options.confirm ?? true,
    callback: null,
    inAuthCallback: false,
  };
  const outsideCallback = () => assert.equal(state.inAuthCallback, false, 'SDK requests must not run inside the synchronous auth callback');
  const client = {
    auth: {
      async getSession() {
        outsideCallback(); calls.sessions++;
        return state.getSession ? state.getSession() : { data: { session: state.session }, error: null };
      },
      onAuthStateChange(callback) {
        state.callback = callback;
        return { data: { subscription: { unsubscribe() { calls.unsubscribed++; } } } };
      },
      async signInWithOtp(args) { outsideCallback(); calls.signins.push(args); return state.signin(args); },
      async signOut() { outsideCallback(); calls.signouts++; return state.signout(); },
    },
    from(table) {
      outsideCallback(); assert.equal(table, 'work_profiles');
      return {
        select(columns) {
          assert.equal(columns, '*');
          return { eq(column, id) {
            assert.equal(column, 'user_id');
            return { async maybeSingle() { calls.loads.push(id); return state.load(id); } };
          } };
        },
        async upsert(row, args) { calls.upserts.push({ row: { ...row }, args }); return state.save(row); },
        delete() {
          return { async eq(column, id) { assert.equal(column, 'user_id'); calls.deletes.push(id); return state.remove(id); } };
        },
      };
    },
  };
  if (options.beforeInit) options.beforeInit(state);
  const controller = initProfileEditor({
    client: options.configured === false ? null : client,
    root: { getElementById: (id) => elements[id] ?? null },
    origin: 'https://preview.example.test',
    confirmDelete: () => state.confirm,
    schedule: (fn) => { tasks.push(fn); },
  });
  const visible = (id) => !elements[id].classList.contains('hidden');
  const emit = (event, nextSession) => {
    state.session = nextSession;
    state.inAuthCallback = true;
    try {
      const result = state.callback(event, nextSession);
      assert.equal(result, undefined, 'auth callback must not return a Promise');
    } finally { state.inAuthCallback = false; }
  };
  async function settle() {
    for (let i = 0; i < 8; i++) {
      await nextTurn();
      while (tasks.length) tasks.shift()();
    }
  }
  async function boot() { await settle(); await controller.ready; await settle(); }
  return { elements, state, calls, controller, visible, emit, settle, boot };
}

test('unconfigured profiles show the notice without exposing a working editor', async (t) => {
  const h = harness({ configured: false }); t.after(() => h.controller.destroy());
  await h.boot();
  assert.equal(h.visible('not-configured'), true);
  assert.equal(h.visible('profile'), false);
  assert.equal(h.visible('signin'), false);
  assert.equal(h.calls.sessions, 0);
});

test('signed-out startup shows sign-in with clean defaults', async (t) => {
  const h = harness({ session: null }); t.after(() => h.controller.destroy()); await h.boot();
  assert.equal(h.visible('signin'), true); assert.equal(h.visible('profile'), false);
  assert.equal(h.elements.work_style.value, 'any'); assert.equal(h.elements.visible.checked, true);
  assert.deepEqual(h.calls.loads, []);
});

test('loads the current owner profile and preserves unsaved edits on same-user auth refresh', async (t) => {
  const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
  assert.equal(h.elements.name.value, 'Name a'); assert.equal(h.elements.visible.checked, false);
  assert.equal(h.elements['profile-fields'].disabled, false); assert.equal(h.visible('delete'), true);
  h.elements.headline.value = 'Unsaved draft';
  h.emit('TOKEN_REFRESHED', session()); await h.settle();
  assert.equal(h.elements.headline.value, 'Unsaved draft'); assert.deepEqual(h.calls.loads, ['a']);
});

test('account switching clears previous fields before loading an empty new profile', async (t) => {
  const h = harness({ load: async (id) => ({ data: id === 'a' ? profile() : null, error: null }) });
  t.after(() => h.controller.destroy()); await h.boot();
  h.emit('SIGNED_IN', session('b'));
  assert.notEqual(h.elements.name.value, 'Name a'); assert.equal(h.elements.skills.value, '');
  assert.equal(h.elements['profile-fields'].disabled, true);
  await h.settle();
  assert.equal(h.elements.name.value, 'Member b'); assert.equal(h.elements.headline.value, '');
  assert.equal(h.elements.work_style.value, 'any'); assert.equal(h.elements.visible.checked, true);
  assert.equal(h.visible('delete'), false); assert.equal(h.elements['profile-fields'].disabled, false);
});

test('late results from a previous account cannot overwrite the new account', async (t) => {
  const old = deferred();
  const h = harness({ load: async (id) => id === 'a' ? old.promise : { data: profile('b'), error: null } });
  t.after(() => h.controller.destroy()); await h.settle();
  h.emit('SIGNED_IN', session('b')); await h.settle();
  assert.equal(h.elements.name.value, 'Name b');
  old.resolve({ data: profile('a'), error: null }); await h.boot();
  assert.equal(h.elements.name.value, 'Name b'); assert.equal(h.elements.who.textContent, 'b@example.test');
});

for (const mode of ['returned', 'thrown']) {
  test(`profile-load ${mode} error blocks writes and can be retried`, async (t) => {
    const h = harness({ load: async () => {
      if (mode === 'thrown') throw new Error('offline');
      return { data: null, error: { message: 'offline' } };
    } });
    t.after(() => h.controller.destroy()); await h.boot();
    assert.equal(h.elements['profile-fields'].disabled, true); assert.equal(h.visible('retry-profile'), true);
    assert.equal(h.elements['profile-status'].classList.contains('error'), true);
    await h.elements.profile.dispatch('submit'); assert.equal(h.calls.upserts.length, 0);
    h.state.load = async () => ({ data: profile(), error: null });
    await h.elements['retry-profile'].dispatch('click'); await h.settle();
    assert.equal(h.elements.name.value, 'Name a'); assert.equal(h.elements['profile-fields'].disabled, false);
    assert.equal(h.visible('retry-profile'), false);
  });
}

test('session startup failure shows a recoverable error instead of an editable blank profile', async (t) => {
  const h = harness({ beforeInit: (state) => { state.getSession = async () => { throw new Error('offline'); }; } });
  t.after(() => h.controller.destroy()); await h.boot();
  assert.equal(h.visible('profile'), false);
  assert.equal(h.visible('signin'), true);
  assert.equal(h.elements['signin-status'].classList.contains('error'), true);
});

test('sign-in request failures restore the button and repeated submissions are guarded', async (t) => {
  const h = harness({ session: null }); t.after(() => h.controller.destroy()); await h.boot();
  h.elements['signin-email'].value = 'reader@example.test';
  const pending = deferred(); h.state.signin = () => pending.promise;
  const first = h.elements.signin.dispatch('submit'); await h.settle();
  await h.elements.signin.dispatch('submit'); assert.equal(h.calls.signins.length, 1);
  assert.equal(h.elements['signin-submit'].disabled, true);
  pending.reject(new Error('offline')); await first; await h.settle();
  assert.equal(h.elements['signin-submit'].disabled, false);
  assert.equal(h.elements['signin-status'].classList.contains('error'), true);
  assert.equal(h.calls.signins[0].options.emailRedirectTo, 'https://preview.example.test/work/me');
});

for (const mode of ['returned', 'thrown']) {
  test(`sign-out ${mode} error retains the current editor and restores its control`, async (t) => {
    const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
    h.state.signout = async () => {
      if (mode === 'thrown') throw new Error('offline');
      return { error: { message: 'offline' } };
    };
    await h.elements.signout.dispatch('click'); await h.settle();
    assert.equal(h.visible('profile'), true); assert.equal(h.elements.name.value, 'Name a');
    assert.equal(h.elements.signout.disabled, false);
    assert.equal(h.elements['profile-status'].classList.contains('error'), true);
  });
}

test('successful sign-out clears private editor values and statuses', async (t) => {
  const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
  await h.elements.signout.dispatch('click'); await h.settle();
  assert.equal(h.visible('profile'), false); assert.equal(h.visible('signin'), true);
  assert.equal(h.elements.who.textContent, '');
  for (const field of fieldIds) assert.equal(h.elements[field].value, field === 'work_style' ? 'any' : '', field);
  assert.equal(h.elements.visible.checked, true); assert.equal(h.visible('delete'), false);
});

test('save failures restore controls, while repeated submits send only one mutation', async (t) => {
  const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
  const pending = deferred(); h.state.save = () => pending.promise;
  const first = h.elements.profile.dispatch('submit'); await h.settle();
  await h.elements.profile.dispatch('submit'); assert.equal(h.calls.upserts.length, 1);
  assert.equal(h.elements['profile-fields'].disabled, true);
  pending.reject(new Error('offline')); await first; await h.settle();
  assert.equal(h.elements['profile-fields'].disabled, false);
  assert.equal(h.elements['profile-status'].classList.contains('error'), true);
  assert.equal(h.calls.upserts[0].row.user_id, 'a');
  assert.deepEqual(h.calls.upserts[0].args, { onConflict: 'user_id' });
});

test('a successful save reports visibility and validates required trimmed fields', async (t) => {
  const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
  h.elements.name.value = '   ';
  await h.elements.profile.dispatch('submit'); assert.equal(h.calls.upserts.length, 0);
  h.elements.name.value = '  New name  '; h.elements.visible.checked = false;
  await h.elements.profile.dispatch('submit'); await h.settle();
  assert.equal(h.calls.upserts[0].row.name, 'New name');
  assert.equal(h.calls.upserts[0].row.visible, false);
  assert.equal(h.elements['profile-status'].classList.contains('ok'), true);
  assert.equal(h.visible('delete'), true); assert.equal(h.elements['profile-fields'].disabled, false);
});

test('a stale save completion cannot change the next account editor', async (t) => {
  const h = harness({ load: async (id) => ({ data: id === 'a' ? profile() : null, error: null }) });
  t.after(() => h.controller.destroy()); await h.boot();
  const pending = deferred(); h.state.save = () => pending.promise;
  const first = h.elements.profile.dispatch('submit'); await h.settle();
  h.emit('SIGNED_IN', session('b')); await h.settle();
  pending.resolve({ error: null }); await first; await h.settle();
  assert.equal(h.elements.name.value, 'Member b'); assert.equal(h.visible('delete'), false);
  assert.equal(h.elements.who.textContent, 'b@example.test');
  assert.equal(h.elements['profile-status'].classList.contains('ok'), false);
});

test('delete can be cancelled and successful deletion resets work-style and visibility defaults', async (t) => {
  const h = harness({ profile: profile(), confirm: false }); t.after(() => h.controller.destroy()); await h.boot();
  await h.elements.delete.dispatch('click'); assert.equal(h.calls.deletes.length, 0);
  assert.equal(h.elements.name.value, 'Name a');
  h.state.confirm = true; await h.elements.delete.dispatch('click'); await h.settle();
  assert.deepEqual(h.calls.deletes, ['a']); assert.equal(h.visible('delete'), false);
  for (const field of fieldIds) assert.equal(h.elements[field].value, field === 'work_style' ? 'any' : '', field);
  assert.equal(h.elements.visible.checked, true); assert.equal(h.elements['profile-fields'].disabled, false);
  assert.equal(h.elements['profile-status'].classList.contains('ok'), true);
});

test('delete failures preserve fields, restore controls, and guard repeated clicks', async (t) => {
  const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
  const pending = deferred(); h.state.remove = () => pending.promise;
  const first = h.elements.delete.dispatch('click'); await h.settle();
  await h.elements.delete.dispatch('click'); assert.deepEqual(h.calls.deletes, ['a']);
  pending.reject(new Error('offline')); await first; await h.settle();
  assert.equal(h.elements.name.value, 'Name a'); assert.equal(h.visible('delete'), true);
  assert.equal(h.elements['profile-fields'].disabled, false);
  assert.equal(h.elements['profile-status'].classList.contains('error'), true);
});

test('destroy unsubscribes listeners and ignores outstanding profile results', async () => {
  const pending = deferred(); const h = harness({ load: () => pending.promise });
  await h.settle(); h.controller.destroy();
  pending.resolve({ data: profile(), error: null }); await h.settle();
  assert.equal(h.calls.unsubscribed, 1); assert.notEqual(h.elements.name.value, 'Name a');
  await h.elements.profile.dispatch('submit'); assert.equal(h.calls.upserts.length, 0);
});

test('a newer auth event wins over a stale startup getSession result', async (t) => {
  const initial = deferred();
  const h = harness({
    beforeInit: (state) => { state.getSession = () => initial.promise; },
    load: async (id) => ({ data: profile(id), error: null }),
  });
  t.after(() => h.controller.destroy());
  h.emit('SIGNED_IN', session('b')); await h.settle();
  initial.resolve({ data: { session: session('a') }, error: null }); await h.boot();
  assert.equal(h.elements.name.value, 'Name b'); assert.deepEqual(h.calls.loads, ['b']);
});

test('a signed-out event clears the editor while an earlier load is still pending', async (t) => {
  const pending = deferred(); const h = harness({ load: () => pending.promise });
  t.after(() => h.controller.destroy()); await h.settle();
  h.emit('SIGNED_OUT', null);
  pending.resolve({ data: profile(), error: null }); await h.boot();
  assert.equal(h.visible('profile'), false); assert.equal(h.visible('signin'), true);
  assert.equal(h.elements.name.value, ''); assert.equal(h.elements.who.textContent, '');
  assert.equal(h.visible('delete'), false);
});

test('late sign-in delivery results do not modify an account that already signed in', async (t) => {
  const h = harness({ session: null }); t.after(() => h.controller.destroy()); await h.boot();
  const pending = deferred(); h.state.signin = () => pending.promise;
  h.elements['signin-email'].value = 'a@example.test';
  const first = h.elements.signin.dispatch('submit'); await h.settle();
  h.emit('SIGNED_IN', session()); await h.settle();
  pending.resolve({ error: null }); await first; await h.settle();
  assert.equal(h.visible('profile'), true); assert.equal(h.visible('signin'), false);
  assert.equal(h.visible('signin-status'), false);
  assert.equal(h.elements['signin-submit'].disabled, false);
});

for (const action of ['save', 'delete']) {
  test(`${action} returned errors preserve data and reenable editing`, async (t) => {
    const h = harness({ profile: profile() }); t.after(() => h.controller.destroy()); await h.boot();
    if (action === 'save') {
      h.state.save = async () => ({ error: { message: 'write denied' } });
      await h.elements.profile.dispatch('submit');
    } else {
      h.state.remove = async () => ({ error: { message: 'write denied' } });
      await h.elements.delete.dispatch('click');
    }
    await h.settle();
    assert.equal(h.elements.name.value, 'Name a'); assert.equal(h.visible('delete'), true);
    assert.equal(h.elements['profile-fields'].disabled, false);
    assert.equal(h.elements['profile-status'].classList.contains('error'), true);
  });
}
