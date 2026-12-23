// Local operator only. Reset one verified account while the office service is stopped.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { lstatSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { recordActivity, transact } from '../server/store.mjs'

export function resetAccount(root, actor) {
  if (!['Russ', 'Danny'].includes(actor)) throw new Error('Specify Russ or Danny.')
  const dir = join(root, 'private')
  const folder = lstatSync(dir)
  if (!folder.isDirectory() || folder.uid !== process.getuid() || folder.mode & 0o077)
    throw new Error('Check private directory ownership and access.')
  const path = join(dir, 'office.sqlite')
  if (!lstatSync(path).isFile()) throw new Error('Office database missing.')
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON')
    transact(db, () => {
      const changed = db
        .prepare('UPDATE office_accounts SET handle=? WHERE actor=?')
        .run(randomBytes(32), actor)
      if (!changed.changes) throw new Error('Account missing.')
      db.prepare('DELETE FROM office_keys WHERE actor=?').run(actor)
      db.prepare('DELETE FROM office_setup WHERE actor=?').run(actor)
      recordActivity(db, 'Site operator', 'Reset office access for ' + actor)
      // Replace the old code before committing. A failed commit must never revive an old secret.
      const file = join(dir, actor.toLowerCase() + '-access.txt')
      const tmp = file + '.' + randomBytes(12).toString('hex')
      writeFileSync(tmp, randomBytes(24).toString('base64url') + '\n', { mode: 0o600, flag: 'wx' })
      renameSync(tmp, file)
    })
  } finally {
    db.close()
  }
}
if (import.meta.main) {
  process.umask(0o077)
  const service = 'russ-realty-office.service'
  const property = (name) =>
    execFileSync('systemctl', ['--user', 'show', '-p', name, '--value', service], { encoding: 'utf8' }).trim()
  const root = process.env.RUSS_ROOT
  if (
    process.argv.length !== 4 ||
    process.argv[2] !== '--reset' ||
    !root ||
    property('WorkingDirectory') !== root ||
    property('ActiveState') !== 'inactive'
  )
    throw new Error('Use --reset Russ or --reset Danny with RUSS_ROOT set and the office stopped.')
  resetAccount(root, process.argv[3])
  console.log('Reset the selected account. Start the office service and enroll a new passkey.')
}
