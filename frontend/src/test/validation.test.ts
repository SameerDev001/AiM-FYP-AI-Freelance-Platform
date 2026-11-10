import { describe, it, expect } from 'vitest'
import { fieldErrors, onboardingSchema, profileSchema, apiErrorMessage } from '../lib/validation'
import { parseSelfAssignableRole } from '../lib/roles'

describe('UC-01 validation', () => {
  it('requires a display name of at least 2 characters', () => {
    const r = onboardingSchema.safeParse({ role: 'CLIENT', name: ' a ', bio: '' })
    expect(r.success).toBe(false)
    if (!r.success) expect(fieldErrors(r.error).name).toMatch(/at least 2/)
  })

  it('only accepts skills on a developer account', () => {
    const base = { name: 'Ali Khan', bio: '', phone: '', location: '', skills: ['React'] }
    expect(onboardingSchema.safeParse({ ...base, role: 'DEVELOPER' }).success).toBe(true)
    const client = onboardingSchema.safeParse({ ...base, role: 'CLIENT' })
    expect(client.success).toBe(false)
    if (!client.success) expect(fieldErrors(client.error).skills).toMatch(/developer/)
  })

  it('never accepts ADMIN as a self-chosen role', () => {
    expect(onboardingSchema.safeParse({ role: 'ADMIN', name: 'Ali', bio: '' }).success).toBe(false)
    expect(parseSelfAssignableRole('admin')).toBeNull()
    expect(parseSelfAssignableRole('developer')).toBe('DEVELOPER')
  })

  it('accepts an empty or valid phone, rejects junk', () => {
    const base = { name: 'Ali Khan', bio: '', location: '', skills: [] }
    expect(profileSchema.safeParse({ ...base, phone: '' }).success).toBe(true)
    expect(profileSchema.safeParse({ ...base, phone: '+92 300 1234567' }).success).toBe(true)
    const bad = profileSchema.safeParse({ ...base, phone: 'call me' })
    expect(bad.success).toBe(false)
    if (!bad.success) expect(fieldErrors(bad.error).phone).toMatch(/digits/)
  })

  it('caps skill tags at 20', () => {
    const skills = Array.from({ length: 21 }, (_, i) => `skill${i}`)
    const r = profileSchema.safeParse({ name: 'Ali', bio: '', phone: '', location: '', skills })
    expect(r.success).toBe(false)
  })

  it('turns API errors into plain language', () => {
    expect(apiErrorMessage({ response: { status: 429 } }, 'x')).toMatch(/too many attempts/i)
    expect(apiErrorMessage({ response: { status: 400, data: { message: ['A.', 'B.'] } } }, 'x')).toBe('A. B.')
    expect(apiErrorMessage({}, 'fallback')).toBe('fallback')
  })
})
