// A buyer can request a page, never an import command, a new seed, or a
// provider query. Only an opted-in, installed site may request an overdue
// incremental refresh. The independent writer owns all network access.
import { execFile } from 'node:child_process'

const interval = 15 * 60_000
const horizon = 7 * 24 * 60 * 60_000
export function demandRefresh(launch = startPrivateJob, now = Date.now) {
  let earliest = 0
  return (db) => {
    const at = now()
    if (at < earliest) return
    const last = db
      .prepare(
        "SELECT started,completed FROM replication WHERE id=1 AND state='ready' AND media=3 AND length(cursor)>0 AND NOT EXISTS(SELECT 1 FROM transfer) AND NOT EXISTS(SELECT 1 FROM web_backfill WHERE next IS NOT NULL)",
      )
      .get()
    // Fail closed even when the website is the first reader after a restore.
    if (
      !last ||
      !Number.isSafeInteger(last.started) ||
      !Number.isSafeInteger(last.completed) ||
      last.started <= 0 ||
      last.started > last.completed ||
      last.completed > at ||
      at - last.started >= horizon ||
      at - last.started < interval
    )
      return
    earliest = at + interval
    launch()
  }
}

function startPrivateJob() {
  const { HOME, USER, XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS } = process.env
  // Relative to the fixed office service working directory. The systemd
  // unit has a single fixed name and cannot overlap another transfer.
  execFile(
    '/usr/bin/bash',
    ['office/idx/deploy/idx/private-stage.sh', '--finish-photos'],
    {
      env: {
        HOME,
        USER,
        XDG_RUNTIME_DIR,
        DBUS_SESSION_BUS_ADDRESS,
        PATH: '/usr/bin:/bin',
        SOMO_IDX_APPROVED: 'yes',
        SOMO_IDX_SEPARATE_MEDIA: 'yes',
      },
      timeout: 10_000,
      maxBuffer: 4096,
    },
    (error) => {
      if (error) console.warn('An IDX transfer is active or the private writer could not start.')
    },
  )
}
