import { z } from 'zod'

/**
 * Client-side validation for UC-01 forms. Mirrors the backend DTO rules so
 * users get plain-language errors before a request is sent (NFR-USE-03).
 */

export const nameSchema = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters.')
  .max(120, 'Display name must be 120 characters or fewer.')

export const bioSchema = z.string().trim().max(2000, 'Keep this under 2000 characters.')

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 ()-]{6,19}$/, 'Phone number should contain 7–20 digits, optionally starting with +.')

export const skillTagSchema = z
  .string()
  .trim()
  .min(1, 'Skill tag cannot be empty.')
  .max(40, 'Each skill tag must be 40 characters or fewer.')

/** Splits a comma-separated skills field into tags. */
export const parseSkills = (raw: string) =>
  raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)

/** The single onboarding screen. Optional fields may be left blank. */
export const onboardingSchema = z
  .object({
    role: z.enum(['CLIENT', 'DEVELOPER'], { error: 'Choose whether you want to hire or to work.' }),
    name: nameSchema,
    bio: bioSchema,
    phone: z.union([z.literal(''), phoneSchema]),
    location: z.string().trim().max(120, 'Keep the city under 120 characters.'),
    skills: z.array(skillTagSchema).max(20, 'You can add up to 20 skills.'),
  })
  .refine((v) => v.role === 'DEVELOPER' || v.skills.length === 0, {
    path: ['skills'],
    message: 'Skills are only for developer accounts.',
  })

export const profileSchema = z.object({
  name: nameSchema,
  bio: bioSchema,
  phone: z.union([z.literal(''), phoneSchema]),
  location: z.string().trim().max(120, 'Location must be 120 characters or fewer.'),
  skills: z.array(skillTagSchema).max(20, 'You can add up to 20 skill tags.'),
})

export type OnboardingInput = z.infer<typeof onboardingSchema>
export type ProfileInput = z.infer<typeof profileSchema>

/** Flatten a Zod error into { field: firstMessage }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form')
    if (!out[key]) out[key] = issue.message
  }
  return out
}

/** Pull a readable message out of an API (axios) error. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const res = (err as { response?: { status?: number; data?: { message?: string | string[] } } })?.response
  if (res?.status === 429) return 'Too many attempts. Please wait a minute and try again.'
  const msg = res?.data?.message
  if (Array.isArray(msg)) return msg.join(' ')
  if (typeof msg === 'string' && msg) return msg
  if (!res && (err as Error)?.message === 'Network Error') {
    return 'Cannot reach the AiM server. Check your connection and try again.'
  }
  return fallback
}
