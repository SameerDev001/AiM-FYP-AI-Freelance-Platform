import { createBrowserRouter } from 'react-router-dom'
import { RootLayout } from '../layouts/RootLayout'
import { HomeGate, GuestOnly } from '../components/auth/HomeGate'
import { ProtectedRoute } from '../components/auth/ProtectedRoute'
// Code splitting: the landing page ships in the main bundle; every other page is its own chunk.
import {
  TryPage,
  LoginPage,
  RegisterPage,
  SsoCallbackPage,
  OnboardingPage,
  ProfilePage,
  ClientDashboardPage,
  ScopingPage,
  EstimatePage,
  MatchesPage,
  DeveloperDashboardPage,
  InvitationsPage,
  AdminDashboardPage,
} from './lazyPages'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: <HomeGate />,
      },
      {
        path: 'try',
        element: <TryPage />,
      },
      {
        path: 'login/*',
        element: (
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        ),
      },
      {
        path: 'register/*',
        element: (
          <GuestOnly>
            <RegisterPage />
          </GuestOnly>
        ),
      },
      {
        path: 'sso-callback/*',
        element: <SsoCallbackPage />,
      },
      {
        path: 'onboarding',
        element: (
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'profile',
        element: (
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'client',
        element: (
          <ProtectedRoute allowedRoles={['CLIENT']}>
            <ClientDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'client/projects/:id',
        element: (
          <ProtectedRoute allowedRoles={['CLIENT']}>
            <ScopingPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'client/projects/:id/estimate',
        element: (
          <ProtectedRoute allowedRoles={['CLIENT']}>
            <EstimatePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'client/projects/:id/matches',
        element: (
          <ProtectedRoute allowedRoles={['CLIENT']}>
            <MatchesPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'developer/invitations',
        element: (
          <ProtectedRoute allowedRoles={['DEVELOPER']}>
            <InvitationsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'developer',
        element: (
          <ProtectedRoute allowedRoles={['DEVELOPER']}>
            <DeveloperDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin',
        element: (
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <AdminDashboardPage />
          </ProtectedRoute>
        ),
      },
    ],
  },
])
