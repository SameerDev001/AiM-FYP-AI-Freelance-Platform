import { lazy } from 'react'
import { pages } from './pages'

/** Route pages, each loaded as its own chunk when first opened. */
export const TryPage = lazy(() => pages.try().then((m) => ({ default: m.TryPage })))
export const LoginPage = lazy(() => pages.login().then((m) => ({ default: m.LoginPage })))
export const RegisterPage = lazy(() => pages.register().then((m) => ({ default: m.RegisterPage })))
export const SsoCallbackPage = lazy(() => pages.ssoCallback().then((m) => ({ default: m.SsoCallbackPage })))
export const OnboardingPage = lazy(() => pages.onboarding().then((m) => ({ default: m.OnboardingPage })))
export const ProfilePage = lazy(() => pages.profile().then((m) => ({ default: m.ProfilePage })))
export const ClientDashboardPage = lazy(() => pages.client().then((m) => ({ default: m.ClientDashboardPage })))
export const ScopingPage = lazy(() => pages.scoping().then((m) => ({ default: m.ScopingPage })))
export const EstimatePage = lazy(() => pages.estimate().then((m) => ({ default: m.EstimatePage })))
export const MatchesPage = lazy(() => pages.matches().then((m) => ({ default: m.MatchesPage })))
export const DeveloperDashboardPage = lazy(() => pages.developer().then((m) => ({ default: m.DeveloperDashboardPage })))
export const InvitationsPage = lazy(() => pages.invitations().then((m) => ({ default: m.InvitationsPage })))
export const AdminDashboardPage = lazy(() => pages.admin().then((m) => ({ default: m.AdminDashboardPage })))
