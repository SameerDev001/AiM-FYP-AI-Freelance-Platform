import React from 'react'
import { useNavigate } from 'react-router-dom'
import { HandleSSOCallback } from '@clerk/react'
import './auth.css'

/**
 * Return point from Google / GitHub. Clerk finishes the sign-in (or transfers a
 * first-time user to sign-up) and we continue to /onboarding, which sends
 * existing users to their dashboard and new users to the details form.
 */
export const SsoCallbackPage: React.FC = () => {
  const navigate = useNavigate()

  return (
    <div className="au-page au-center">
      <div className="au-callback" role="status">
        <span className="au-callback__dot" aria-hidden="true" />
        Signing you in…
      </div>
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => {
          const to = decorateUrl('/onboarding')
          if (to.startsWith('http')) window.location.href = to
          else navigate(to, { replace: true })
        }}
        navigateToSignIn={() => navigate('/login', { replace: true })}
        navigateToSignUp={() => navigate('/register', { replace: true })}
      />
    </div>
  )
}

export default SsoCallbackPage
