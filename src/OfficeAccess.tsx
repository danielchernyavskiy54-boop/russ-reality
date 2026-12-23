import { useState } from 'react'
import { ArrowLeft, Check, KeyRound, LogIn } from 'lucide-react'
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { Brand } from './ui'
import { OfficeError, officeRequest } from './officeApi'

export type Setup = { actor: string; until: number }
export type Security = {
  keys: { number: number; current: boolean; created: string; lastUsed: string | null }[]
  canAdd: boolean
}
type Controls = {
  busy: boolean
  run: (task: () => Promise<void>) => Promise<void>
  save: (action: string, data: object) => Promise<boolean>
  registered: (signedIn: boolean) => Promise<void>
}
const unsupported = 'Open this page in Chrome, Edge or Safari on a device with a screen lock.'
const supported = () => window.isSecureContext && browserSupportsWebAuthn()
export function accessError(e: unknown) {
  if (e instanceof OfficeError) return e.message
  if (e instanceof Error) {
    if (e.name === 'InvalidStateError')
      return 'This device already has a sign-in saved. Try signing in with it.'
    if (e.name === 'NotAllowedError' || e.name === 'AbortError')
      return 'Device verification canceled or unavailable. Try again.'
    if (['SecurityError', 'NotSupportedError'].includes(e.name)) return unsupported
  }
  return 'Unable to finish. Check your connection and try again.'
}
async function register({ registered }: Controls) {
  const optionsJSON = await officeRequest<PublicKeyCredentialCreationOptionsJSON>(
    'passkey/register-options',
    {},
  )
  const response = await startRegistration({ optionsJSON })
  const result = await officeRequest<{ signedIn: boolean }>('passkey/register', response)
  await registered(result.signedIn)
}

export function OfficeSignIn(
  props: Controls & {
    issue: string
    notice: string
    setup?: Setup
    setSetup: (pending: Setup) => void
    reset: () => void
  },
) {
  const { save, run, busy, issue, notice, reset, setup, setSetup } = props
  const [code, showCode] = useState(false)
  const passkeys = supported()
  const login = () =>
    run(async () => {
      const optionsJSON = await officeRequest<PublicKeyCredentialRequestOptionsJSON>(
        'passkey/login-options',
        {},
      )
      const assertion = await startAuthentication({ optionsJSON })
      await save('passkey/login', assertion)
    })

  return (
    <main className="officeGate">
      <div className="officePhoto">
        <Brand />
      </div>
      <div className="officeForm">
        <section className="officePanel" aria-labelledby="office-title">
          <h1 id="office-title">
            {setup ? 'Welcome, ' + setup.actor : code ? 'Access code' : 'Office sign-in'}
          </h1>
          {issue && (
            <p className="officeError" role="alert">
              {issue}
            </p>
          )}
          {!passkeys ? (
            <p>{unsupported}</p>
          ) : setup ? (
            <>
              <p>Save a passkey to sign in the same way you unlock your device.</p>
              <button className="btn ink" disabled={busy} onClick={() => void run(() => register(props))}>
                <KeyRound size={21} aria-hidden /> Create passkey
              </button>
              <small>
                Finish in this browser by{' '}
                {new Date(setup.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
              </small>
            </>
          ) : code ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (busy) return
                  const value = String(new FormData(e.currentTarget).get('code') || '').trim()
                  void run(async () => {
                    setSetup(await officeRequest<Setup>('setup', { code: value }))
                    showCode(false)
                  })
                }}
              >
                <label>
                  One-time access code
                  <input
                    name="code"
                    type="password"
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    maxLength={80}
                    autoFocus
                  />
                </label>
                <button className="btn ink" disabled={busy}>
                  Continue
                </button>
              </form>
              <button
                className="gateLink"
                disabled={busy}
                onClick={() => {
                  reset()
                  showCode(false)
                }}
              >
                <ArrowLeft size={16} aria-hidden /> Back to sign-in
              </button>
            </>
          ) : (
            <>
              {notice ? (
                <p role="status" className="accessSuccess">
                  <Check size={19} aria-hidden />
                  {notice}
                </p>
              ) : (
                <p>Use your device to confirm it’s you.</p>
              )}
              <div className="gateActions">
                <button className="btn ink" disabled={busy} onClick={login}>
                  <LogIn size={21} aria-hidden /> Sign in
                </button>
                {!notice && (
                  <button
                    className="btn outline"
                    disabled={busy}
                    onClick={() => {
                      reset()
                      showCode(true)
                    }}
                  >
                    <KeyRound size={19} aria-hidden /> Enter access code
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}

export function OfficeAccess(
  props: Controls & {
    security: Security
    dateText: (s: string) => string
  },
) {
  const { busy, run, save, security, dateText } = props
  const [removing, remove] = useState<number | null>(null)
  const { keys, canAdd } = security
  return (
    <div className="accountOptions">
      <details>
        <summary>
          <KeyRound size={18} aria-hidden />
          Manage passkeys
        </summary>
        {keys.map((key, index) => (
          <div key={key.number} className="passkeyItem">
            <KeyRound size={20} aria-hidden />
            <div>
              <strong>
                Passkey {index + 1}
                {key.current ? ' · In use' : ''}
              </strong>
              <small>Created {dateText(key.created)}</small>
              <small>{key.lastUsed ? 'Last used ' + dateText(key.lastUsed) : 'Not used yet'}</small>
            </div>
            {!key.current && removing !== key.number && (
              <button className="lineLink" disabled={busy} onClick={() => remove(key.number)}>
                Remove
              </button>
            )}
            {removing === key.number && (
              <div className="confirmRemove">
                <p>This removes access on all devices using this passkey and ends their sessions.</p>
                <button
                  className="btn ink"
                  disabled={busy}
                  onClick={async () => {
                    if (await save('passkey/remove', { number: key.number })) remove(null)
                  }}
                >
                  Remove passkey
                </button>
                <button className="btn outline" disabled={busy} onClick={() => remove(null)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        ))}
        {canAdd &&
          (supported() ? (
            <button
              className="btn ink addPasskey"
              disabled={busy}
              onClick={() => void run(() => register(props))}
            >
              <KeyRound size={21} aria-hidden />
              Add another passkey
            </button>
          ) : (
            <p>{unsupported}</p>
          ))}
      </details>
    </div>
  )
}
