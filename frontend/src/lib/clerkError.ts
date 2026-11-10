/** Readable message from a Clerk error (signal API returns ClerkError objects). */
export function clerkMessage(err: unknown, fallback: string): string {
  const e = err as { longMessage?: string; message?: string; errors?: { longMessage?: string; message?: string }[] } | null
  return e?.errors?.[0]?.longMessage || e?.errors?.[0]?.message || e?.longMessage || e?.message || fallback
}
