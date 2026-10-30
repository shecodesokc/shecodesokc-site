import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Past speakers: one markdown file per talk in src/content/speakers/
const speakers = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/speakers' }),
  schema: z.object({
    name: z.string(),
    talk: z.string(),
    date: z.coerce.date(),
    video: z.string().url().optional(),
    thumbnail: z.string().optional(), // optional local copy of the linked recording's thumbnail
    slides: z.string().url().optional(),
    links: z
      .object({
        linkedin: z.string().url().optional(),
        github: z.string().url().optional(),
        website: z.string().url().optional(),
      })
      .optional(),
    photo: z.string().optional(), // path under /public, e.g. /photos/jane.jpg
  }),
});

// Members of the month: one markdown file per month in src/content/members/
const members = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/members' }),
  schema: z.object({
    name: z.string(),
    month: z.coerce.date(), // any day in the month, e.g. 2026-08-01
    role: z.string().optional(),
    // 'award' = Techlahoma Member of the Month. 'spotlight' = any member we want to feature.
    type: z.enum(['award', 'spotlight']).default('award'),
    photo: z.string().optional(),
    links: z
      .object({
        linkedin: z.string().url().optional(),
        github: z.string().url().optional(),
        website: z.string().url().optional(),
      })
      .optional(),
  }),
});

// Job listings: one markdown file per role in src/content/jobs/. Delete the file when it's filled.
const jobs = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/jobs' }),
  schema: z.object({
    title: z.string(),
    company: z.string(),
    location: z.string().optional(),
    url: z.string().url(),
    posted: z.coerce.date(),
    expires: z.coerce.date().optional(), // hidden automatically after this date
  }),
});

export const collections = { speakers, members, jobs };
