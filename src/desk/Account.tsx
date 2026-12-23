import { useState, useEffect } from 'react'
import { Bell, BellOff, ExternalLink, LogOut } from 'lucide-react'
import { useDesk, Sheet } from './shared'
async function deviceId(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}
export function Account() {
  const {
    data: { actor, alerts },
    access,
    busy,
    save,
  } = useDesk()
  const [sub, set] = useState<PushSubscription | null>(null)
  const [working, work] = useState(false)
  const [notice, tell] = useState('')
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  useEffect(() => {
    if (!supported) return
    let live = true
    navigator.serviceWorker
      .getRegistration('/admin')
      .then((reg) => reg?.pushManager.getSubscription())
      .then(async (item) => {
        const active = item && alerts.devices.includes(await deviceId(item.endpoint))
        if (live) set(active ? item! : null)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [alerts, supported])
  const toggle = async () => {
    work(true)
    tell('')
    try {
      if (sub) {
        if (await save('crm/push', { endpoint: sub.endpoint, remove: true })) {
          await sub.unsubscribe().catch(() => {})
          set(null)
        }
        return
      }
      if ((await Notification.requestPermission()) !== 'granted') {
        tell('Notifications are off. Allow notifications in device settings to try again.')
        return
      }
      await navigator.serviceWorker.register('/office-sw.js', { scope: '/admin' })
      const reg = await navigator.serviceWorker.ready
      const active = await reg.pushManager.getSubscription()
      const key = Uint8Array.from(
        atob(
          alerts.pushKey.replace(/-/g, '+').replace(/_/g, '/') +
            '='.repeat((4 - (alerts.pushKey.length % 4)) % 4),
        ),
        (x) => x.charCodeAt(0),
      )
      if (active && !alerts.devices.includes(await deviceId(active.endpoint))) {
        if (
          !window.confirm(
            'This device has an existing notification subscription. Replace it for ' + actor + '?',
          )
        )
          return
        await active.unsubscribe()
      }
      const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      if (await save('crm/push', fresh.toJSON())) set(fresh)
      else await fresh.unsubscribe()
    } catch {
      tell('Couldn’t set up this device. Check notification permissions and try again.')
    } finally {
      work(false)
    }
  }
  return (
    <Sheet title={actor + '’s account'}>
      <div className="rr-line">
        <a className="rr-link" href="/" target="_blank" rel="noreferrer">
          Open website <ExternalLink />
        </a>
        <button className="rr-btn" disabled={busy || working} onClick={() => void save('logout', {})}>
          <LogOut />
          Sign out
        </button>
      </div>
      <div className="rr-section">
        <h3>New inquiry alerts</h3>
        <p>Alerts say a message arrived. Client details stay inside the office.</p>
        {!alerts.worker && (
          <p role="status" className="rr-warn">
            The delivery service is offline. Check Today for new inquiries.
          </p>
        )}
        {supported ? (
          <button
            disabled={(!sub && !alerts.pushKey) || busy || working}
            className="rr-btn gold"
            onClick={toggle}
          >
            {sub ? <BellOff /> : <Bell />}
            {working ? 'Updating…' : sub ? 'Turn off on this device' : 'Notify me on this device'}
          </button>
        ) : (
          <p>
            To enable alerts on iPhone, open this page in Safari, tap Share, then Add to Home Screen. Open
            Russ Office from the new icon and sign in.
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {alerts.devices.length > 0 && (
          <div className="rr-line">
            <small>
              {alerts.devices.length} subscribed {alerts.devices.length === 1 ? 'device' : 'devices'}
            </small>
            <button
              disabled={busy || working}
              className="rr-link"
              onClick={async () => {
                if (
                  window.confirm('Stop alerts on all of your devices?') &&
                  (await save('crm/disable-push', {}))
                ) {
                  await sub?.unsubscribe().catch(() => {})
                  set(null)
                }
              }}
            >
              Disable all
            </button>
          </div>
        )}
        <div className="rr-line">
          <div>
            <b>Email</b>
            <small>{!alerts.emailReady ? 'Sending setup incomplete' : alerts.emailOn ? 'On' : 'Off'}</small>
          </div>
          {alerts.emailReady && (
            <button
              className="rr-btn"
              disabled={busy}
              onClick={() => void save('crm/email', { on: !alerts.emailOn })}
            >
              {alerts.emailOn ? 'Turn off' : 'Turn on'}
            </button>
          )}
        </div>
        {!!alerts.failed && (
          <p className="rr-warn">
            {alerts.failed} failed alerts in the last 24 hours. All inquiries remain in Leads.
          </p>
        )}
      </div>
      {access}
    </Sheet>
  )
}
