// Pages Function and local wrangler entry. Only the default export is a handler.
import { handleForm, maintainForms, handleTimingToken } from './forms.mjs';
import { handleAccount } from './accounts.mjs';
import { handleProject } from './projects.mjs';
import { handleConfirm, handleUnsubscribe, handleNewsletterAdmin } from './newsletter.mjs';

function normalize(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

export default {
  async fetch(request, env, ctx) {
    const path = normalize(new URL(request.url).pathname);
    if (path === '/api/forms/token') return handleTimingToken(request, env, Date.now());
    if (path === '/api/forms') return handleForm(request, env, ctx, Date.now(), fetch);
    if (path === '/api/projects') return handleProject(request, env, ctx, Date.now(), fetch);
    if (path === '/admin' || path === '/api/admin/projects' || path.startsWith('/api/auth/') || path === '/api/profiles' || path === '/api/profiles/me') {
      return handleAccount(request, env, ctx, Date.now());
    }
    if (path === '/newsletter/confirm') return handleConfirm(request, env, Date.now());
    if (path === '/newsletter/unsubscribe') return handleUnsubscribe(request, env, Date.now());
    if (path === '/admin/newsletter') return handleNewsletterAdmin(request, env, Date.now());
    if (env.ASSETS?.fetch) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  },
  async scheduled(_event, env) {
    await maintainForms(env);
  },
};
