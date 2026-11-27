import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useQueryClient } from '@tanstack/react-query'
import { Alert, Button } from '@mui/material'
import { AlertCircle, Info } from '../icons'
import { scopingService } from '../../services/scoping.service'
import { apiErrorMessage } from '../../lib/validation'
import { clearTrial, hasTrialToImport, readTrial } from '../../lib/trialStore'

/** True while an import is in flight, so a second mount cannot start another one. */
let importing = false

/**
 * Saves a brief started in the free trial to the signed-in client's account.
 *
 * It lives in the dashboard shell, so it runs right after any client signs up or
 * logs in, whichever page they land on. The trial stays in the browser until the
 * project is saved, so a failure loses nothing and can be retried.
 */
export const TrialImportNotice: React.FC = () => {
  const { getToken } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [state, setState] = useState<'idle' | 'working' | 'failed'>(() => (hasTrialToImport() ? 'working' : 'idle'))
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    const snapshot = readTrial()
    if (!snapshot || !snapshot.turns.some((t) => t.role === 'user') || importing) return
    importing = true
    setState('working')
    setError(null)
    try {
      const token = await getToken()
      if (!token) throw new Error('Your session has expired. Please sign in again.')
      const project = await scopingService.importConversation(snapshot.turns, token)
      clearTrial() // only after it is saved
      setState('idle')
      void queryClient.invalidateQueries({ queryKey: ['scoping', 'projects'] })
      navigate(`/client/projects/${project.id}`)
    } catch (err) {
      setState('failed')
      setError(apiErrorMessage(err, 'Your free-trial brief could not be saved yet.'))
    } finally {
      importing = false
    }
  }

  useEffect(() => {
    void run()
    // Runs once when the shell opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (state === 'working') {
    return (
      <Alert severity="info" icon={<Info size={22} />} sx={{ m: 2 }} role="status">
        Saving the brief you started in the free trial to your account...
      </Alert>
    )
  }
  if (state === 'failed') {
    return (
      <Alert
        severity="warning"
        icon={<AlertCircle size={22} />}
        sx={{ m: 2 }}
        action={
          <Button color="inherit" size="small" onClick={() => void run()}>
            Try again
          </Button>
        }
      >
        {error} Your trial brief is still kept in this browser.
      </Alert>
    )
  }
  return null
}
