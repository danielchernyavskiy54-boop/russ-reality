// Import a private JSON file once. Never available as a public upload.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { clients } from '../server/clients.mjs'
import { importPartners } from '../server/partners.mjs'
import { check } from '../server/store.mjs'

process.umask(0o077)
const root = process.env.RUSS_ROOT,
  file = process.argv[2]
check(root && file, 'Set RUSS_ROOT and pass a private JSON file.')
const path = join(root, 'private', 'clients.sqlite')
for (const name of [file, path]) {
  const s = statSync(name)
  check(s.isFile() && s.uid === process.getuid() && !(s.mode & 0o077), 'Expected an owner-only file.')
}
const rows = JSON.parse(readFileSync(file, 'utf8'))
const db = clients(path)
try {
  const added = importPartners(db, rows)
  console.log(
    'Added',
    added,
    'partners. Skipped',
    rows.length - added,
    'existing entries. No email jobs created.',
  )
} finally {
  db.close()
}
