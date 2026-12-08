// Cloudflare Turnstile spam protection.
// Set PUBLIC_TURNSTILE_SITE_KEY in the build environment to enable.
// The secret key (TURNSTILE_SECRET_KEY) stays on the Worker, never in the browser bundle.
export const turnstileSiteKey = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY as string | undefined;
export const turnstileEnabled = Boolean(turnstileSiteKey);
