import { googleClient, connectGoogle } from './google-client.mjs'
export { grantFile, redirect, googleSettings as mailboxSettings } from './google-client.mjs'
export const scopes = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
]

export function partnerClient(dir = './private/partner-mail') {
  return googleClient(dir)
}
export async function connectMail(session, mail, action, input) {
  return connectGoogle(session, mail, action, input, scopes)
}
