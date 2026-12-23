import { useEffect, useState } from 'react'
import { officeRequest, OfficeError } from './officeApi'
import { OfficeAccess, OfficeSignIn, accessError, type Setup } from './OfficeAccess'
import { Dashboard } from './desk/Dashboard'
import type { Save, Workspace } from './desk/model'
import './office.css'
import './desk/desk.css'

const dateText = (value: string) =>
  new Date(value.length === 10 ? value + 'T12:00:00Z' : value).toLocaleDateString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
export default function Office() {
  const [data, set] = useState<Workspace | null>(null),
    [busy, working] = useState(true),
    [issue, error] = useState(''),
    [notice, inform] = useState('')
  const [offline, disconnected] = useState(false)
  const [setup, setSetup] = useState<Setup>()

  const clear = () => {
    set(null)
    setSetup(undefined)
    inform('')
    disconnected(false)
  }
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const status = await officeRequest<{ signedIn: boolean; setup?: Setup }>('session')
        if (status.signedIn) {
          const state = await officeRequest<Workspace>('')
          if (live) set(state)
        } else if (live) {
          clear()
          setSetup(status.setup)
        }
      } catch {
        if (live) {
          clear()
          error('Office unavailable. Please reload to try again.')
        }
      } finally {
        if (live) working(false)
      }
    }
    void load()
    const reload = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', reload)
    return () => {
      live = false
      window.removeEventListener('pageshow', reload)
    }
  }, [])
  useEffect(() => {
    if (!data?.expires) return
    const expire = () => {
      clear()
      error('Your office session ended. Sign in again.')
    }
    const timer = setTimeout(expire, Math.max(0, data.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [data?.expires])
  useEffect(() => {
    if (!data || busy) return
    let active = true
    let checking = false
    const check = async () => {
      if (checking || document.hidden) return
      checking = true
      try {
        const s = await officeRequest<{
          signedIn: boolean
          actor?: string
          version?: number
          inventory?: string
        }>('session')
        if (!active) return
        if (!s.signedIn || s.actor !== data.actor) {
          clear()
          error('Sign in again to continue.')
        } else if (
          s.version !== data.version ||
          s.inventory !== data.properties.map((h) => h.revision).join('.')
        ) {
          const updated = await officeRequest<Workspace>('')
          if (active) set(updated)
        }
        if (active) disconnected(false)
      } catch (e) {
        if (active && e instanceof OfficeError && e.status === 401) clear()
        else if (active) disconnected(true)
      } finally {
        checking = false
      }
    }
    const timer = setInterval(check, 12000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    const inbox = (event: MessageEvent) => {
      if (event.data === 'inbox') void check()
    }
    navigator.serviceWorker?.addEventListener('message', inbox)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
      navigator.serviceWorker?.removeEventListener('message', inbox)
    }
  }, [data, busy])
  const save: Save = async (action, values, done) => {
    working(true)
    error('')
    try {
      const result = await officeRequest<Workspace>(action, values)
      if (action === 'logout') clear()
      else {
        set(result)
        done?.(result)
        disconnected(false)
        inform('')
      }
      return true
    } catch (e) {
      if (e instanceof OfficeError && e.status === 401) clear()
      if (e instanceof OfficeError && e.status === 409) {
        try {
          await refresh()
        } catch {
          disconnected(true)
        }
      }
      error(e instanceof OfficeError ? e.message : 'Unable to reach the office. Please retry.')
      return false
    } finally {
      working(false)
    }
  }
  const run = async (task: () => Promise<void>) => {
    working(true)
    error('')
    try {
      await task()
    } catch (e) {
      if (e instanceof OfficeError && e.status === 401) clear()
      error(accessError(e))
    } finally {
      working(false)
    }
  }
  const refresh = async () => set(await officeRequest<Workspace>(''))
  const registered = async (signedIn: boolean) => {
    if (signedIn) return refresh()
    clear()
    inform('All set. Sign in to open the office.')
  }
  const controls = { save, run, registered, busy }
  if (!data)
    return (
      <OfficeSignIn
        {...controls}
        issue={issue}
        setup={setup}
        setSetup={setSetup}
        notice={notice}
        reset={() => {
          error('')
          inform('')
        }}
      />
    )

  return (
    <Dashboard
      key={data.actor}
      {...{ data, busy, save, issue, offline }}
      dismiss={() => error('')}
      access={<OfficeAccess {...controls} security={data.security} dateText={dateText} />}
    />
  )
}
