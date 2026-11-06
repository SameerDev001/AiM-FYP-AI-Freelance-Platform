import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'
import React from 'react'

// Mock @clerk/react for test environments without JSX
vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  Show: ({ when, children }: { when: string; children: React.ReactNode }) =>
    when === 'signed-out' ? children : null,
  SignIn: () => React.createElement('div', { 'data-testid': 'clerk-sign-in' }, 'Sign In Form'),
  SignUp: () => React.createElement('div', { 'data-testid': 'clerk-sign-up' }, 'Sign Up Form'),
  UserButton: () => React.createElement('div', { 'data-testid': 'clerk-user-button' }, 'User Profile'),
  useUser: () => ({ isSignedIn: false, user: null }),
  useAuth: () => ({ isSignedIn: false, userId: null, getToken: async () => null }),
  useClerk: () => ({ signOut: async () => {}, openUserProfile: () => {}, openSignIn: () => {} }),
  // Signal-API stubs so the sign-in and sign-up pages can render in tests.
  useSignIn: () => ({
    signIn: { status: null, sso: async () => ({}), password: async () => ({}), finalize: async () => ({}) },
  }),
  useSignUp: () => ({
    signUp: {
      status: null,
      password: async () => ({}),
      finalize: async () => ({}),
      verifications: { sendEmailCode: async () => ({}), verifyEmailCode: async () => ({}) },
    },
  }),
}))
