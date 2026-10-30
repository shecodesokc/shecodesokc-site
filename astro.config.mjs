import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://shecodesokc.org',
  trailingSlash: 'never',
  build: { format: 'file' },
});
