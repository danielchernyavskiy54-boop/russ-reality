// Mail is always a deliberate office action. No outbox, catch-up delivery or retry worker.
import { randomBytes, randomUUID } from 'node:crypto'
import { check, Problem, transact } from './store.mjs'
import { currentPartner, changed, partnerNote, partnerBusy, suppress } from './partners.mjs'
import { followUpDate, inactive, signature } from '../src/desk/partners.ts'

export function mailStatus(db, mail, actor) {
  const { sender, address, connected, configured, enabled } = mail.status(actor)
  const lastCheck = db.prepare('SELECT lastCheck FROM partner_sync WHERE actor=?').get(actor)?.lastCheck || ''
  return {
    sender,
    address,
    connected,
    configured,
    enabled: !!(sender && connected && address && enabled),
    lastCheck,
  }
}
function enabledMailbox(db, mail, actor, send = false) {
  const box = mailStatus(db, mail, actor)
  check(box.connected && box.sender, 'Connect the sending mailbox first.', 409)
  if (send) check(box.enabled, 'Email sending is off. Your draft is safe.', 403)
  return box
}

function envelope(db, mail, actor, b) {
  const { sender, address } = enabledMailbox(db, mail, actor, true)
  const p = currentPartner(db, b)
  check(
    !inactive(p.stage) && !db.prepare('SELECT 1 FROM partner_stop WHERE email=?').get(p.email),
    'Email is blocked for this business.',
    409,
  )
  check(!partnerBusy(db, p.id), 'Check the previous send first.', 409)
  check(!p.owner || p.owner === actor, 'Only the original sender can reply.', 403)
  const draft = db
    .prepare('SELECT subject,body FROM partner_drafts WHERE partner=? AND actor=?')
    .get(p.id, actor)
  check(draft, 'Save your draft before reviewing it.', 409)
  const root = db
    .prepare("SELECT * FROM partner_events WHERE partner=? AND status='Sent' ORDER BY id LIMIT 1")
    .get(p.id)
  const last = db
    .prepare(
      "SELECT messageId FROM partner_events WHERE partner=? AND (status='Sent' OR kind='Reply') AND messageId<>'' ORDER BY id DESC LIMIT 1",
    )
    .get(p.id)
  if (root) {
    check(
      root.mailbox === sender && root.address === p.email,
      'This conversation belongs to another mailbox.',
      403,
    )
    check(
      draft.subject.replace(/^re:\s*/i, '') === root.subject.replace(/^re:\s*/i, ''),
      'Keep the original subject to reply in this conversation.',
      409,
    )
  }
  return {
    from: sender,
    to: p.email,
    subject: draft.subject,
    text: draft.body + '\n\n' + signature(actor, address),
    thread: root?.thread || '',
    parent: last?.messageId || '',
    root: root?.messageId || '',
  }
}

function recordResult(db, row, result) {
  const ok = result.status === 'Sent' && result.thread && result.remote && result.messageId
  const status = ok ? 'Sent' : result.status === 'Failed' ? 'Failed' : 'Uncertain'
  db.prepare('UPDATE partner_events SET status=?,thread=?,remote=?,messageId=? WHERE id=?').run(
    status,
    ok ? result.thread : '',
    ok ? result.remote : '',
    ok ? result.messageId : row.messageId,
    row.id,
  )
  if (ok) {
    const initial = !db
      .prepare("SELECT 1 FROM partner_events WHERE partner=? AND id<>? AND status='Sent'")
      .get(row.partner, row.id)
    db.prepare(
      "UPDATE partners SET owner=?,stage=CASE WHEN stage='New' THEN 'Contacted' ELSE stage END,replyDue=0,due=CASE WHEN stage='Do not contact' THEN '' ELSE ? END WHERE id=?",
    ).run(row.actor, initial ? followUpDate() : '', row.partner)
    db.prepare('DELETE FROM partner_drafts WHERE partner=?').run(row.partner)
  }
  changed(db, row.actor, row.partner)
  return status
}

export function recoverInterrupted(db) {
  // Call once when starting the one office process, never on an alert worker's DB open.
  transact(db, () => {
    const rows = db.prepare("SELECT * FROM partner_events WHERE status='Sending'").all()
    for (const row of rows) recordResult(db, row, { status: 'Uncertain' })
  })
}

export function asksToStop(body) {
  const fresh = body
    .split(
      /(?:^|\n)\s*(?:>|on .+wrote:|from:\s|--\s*\n|-{2,}\s*original message|real estate advertisement\.)/i,
    )[0]
    .trim()
  return (
    /^(?:(?:please|thanks?)[,.\s!]*)?(?:stop|unsubscribe|opt\s*out|remove me|no more (?:emails?|messages?))\b/im.test(
      fresh,
    ) ||
    /\b(?:do not|don['’]?t|stop|never)\s+(?:contact(?:ing)?|email(?:ing)?|mail(?:ing)?|messag(?:e|ing)|send(?:ing)? (?:me|us))\b|\b(?:unsubscribe (?:me|us)|remove (?:me|us|this address) from|take (?:me|us) off|opt[- ]out (?:of|from))\b/i.test(
      fresh,
    )
  )
}

function acceptReplies(db, root, items) {
  const p = db.prepare('SELECT * FROM partners WHERE id=?').get(root.partner)
  if (!p || root.address !== p.email || root.actor !== p.owner) return 0
  let added = 0
  for (const msg of items) {
    if (msg.thread !== root.thread || msg.from !== p.email || !msg.remote || !msg.body) continue
    const insert = db
      .prepare(
        `INSERT INTO partner_events(partner,at,kind,actor,body,address,subject,mailbox,thread,remote,messageId)
      VALUES(?,?,'Reply',?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
      )
      .run(
        p.id,
        msg.at,
        p.name,
        msg.body.slice(0, 12000),
        p.email,
        msg.subject.slice(0, 300),
        root.mailbox,
        root.thread,
        msg.remote,
        msg.messageId || '',
      )
    if (!insert.changes) continue
    added++
    if (asksToStop(msg.body)) {
      suppress(db, p)
      partnerNote(db, p.id, 'Office', 'Opt-out detected · email blocked')
    } else {
      db.prepare(
        `UPDATE partners SET replyDue=1,due='',stage=CASE WHEN stage IN ('New','Contacted') THEN 'Replied' ELSE stage END
        WHERE id=? AND stage<>'Do not contact'`,
      ).run(p.id)
    }
  }
  if (added) changed(db, root.actor, p.id)
  return added
}

export function partnerMailActions(db, mail) {
  const checking = new Set()
  async function sync(actor, box, id) {
    check(!checking.has(actor), 'Already checking for replies.', 409)
    const roots = db
      .prepare(
        `SELECT * FROM partner_events WHERE id IN (
      SELECT min(id) FROM partner_events WHERE actor=? AND mailbox=? AND status='Sent' AND (? IS NULL OR partner=?) GROUP BY partner,thread
    ) ORDER BY id`,
      )
      .all(actor, box.sender, id, id)
    if (!roots.length) return
    checking.add(actor)
    try {
      const known = db.prepare(
        "SELECT remote FROM partner_events WHERE partner=? AND kind='Reply' AND mailbox=?",
      )
      const replies = await mail.call(actor, {
        kind: 'check',
        from: box.sender,
        threads: roots.map((r) => ({
          thread: r.thread,
          remote: r.remote,
          to: r.address,
          known: known.all(r.partner, r.mailbox).map((x) => x.remote),
        })),
      })
      transact(db, () => {
        for (const root of roots) acceptReplies(db, root, replies.messages)
        if (!id && !replies.partial) {
          db.prepare('INSERT OR REPLACE INTO partner_sync VALUES(?,?)').run(actor, new Date().toISOString())
          changed(db, actor)
        }
      })
      check(!replies.partial, 'Some threads could not be checked. Check Gmail before following up.', 502)
    } finally {
      checking.delete(actor)
    }
  }
  return async (session, action, b, active) => {
    const { actor } = session
    if (action === 'check') {
      await sync(actor, enabledMailbox(db, mail, actor), null)
      return
    }
    if (action === 'review') {
      const data = envelope(db, mail, actor, b)
      const token = randomBytes(24).toString('hex')
      session.partnerReview = { id: b.id, revision: b.revision, data, token, until: Date.now() + 300000 }
      return { from: data.from, to: data.to, subject: data.subject, text: data.text, token }
    }
    if (action === 'reconcile') {
      const box = enabledMailbox(db, mail, actor)
      const p = currentPartner(db, b)
      const row = db
        .prepare(
          "SELECT * FROM partner_events WHERE partner=? AND status='Uncertain' AND actor=? AND mailbox=?",
        )
        .get(p.id, actor, box.sender)
      check(row, 'No unconfirmed send in your mailbox.', 409)
      const result = await mail.call(actor, {
        kind: 'find',
        from: box.sender,
        to: row.address,
        messageId: row.messageId,
      })
      check(active(), 'Session expired.', 401)
      check(
        result.status === 'Sent' ||
          (result.status === 'Missing' &&
            b.confirmMissing === true &&
            Date.parse(row.at) < Date.now() - 300000),
        'No matching sent message found yet. Check Gmail’s Sent folder before clearing this hold.',
        409,
      )
      transact(db, () => {
        currentPartner(db, b)
        recordResult(db, row, result.status === 'Sent' ? result : { status: 'Failed' })
        if (result.status !== 'Sent')
          partnerNote(db, p.id, actor, 'Sender checked Gmail and marked the message unsent.')
      })
      return
    }
    check(action === 'send', 'Unknown email action.', 404)
    const review = session.partnerReview
    delete session.partnerReview
    check(
      review &&
        review.token === b.token &&
        review.id === b.id &&
        review.revision === b.revision &&
        review.until > Date.now(),
      'Review this saved draft again before sending.',
      409,
    )
    const box = enabledMailbox(db, mail, actor, true)
    if (review.data.thread) await sync(actor, box, b.id)
    check(active(), 'Session expired.', 401)
    const data = review.data
    const row = transact(db, () => {
      check(
        JSON.stringify(envelope(db, mail, actor, b)) === JSON.stringify(data),
        'The message changed. Review it again.',
        409,
      )
      const messageId = '<' + randomUUID() + '@russrealty417.com>'
      const record = db
        .prepare(
          `INSERT INTO partner_events(partner,at,kind,actor,body,address,subject,mailbox,messageId,status,request)
        VALUES(?,?,'Email',?,?,?,?,?,?,'Sending',?)`,
        )
        .run(
          b.id,
          new Date().toISOString(),
          actor,
          data.text,
          data.to,
          data.subject,
          data.from,
          messageId,
          review.token,
        )
      changed(db, actor, b.id)
      return db.prepare('SELECT * FROM partner_events WHERE id=?').get(record.lastInsertRowid)
    })
    let result
    try {
      result = await mail.call(actor, { kind: 'send', ...data, messageId: row.messageId })
    } catch {
      result = { status: 'Uncertain' }
    }
    const status = transact(db, () => recordResult(db, row, result))
    if (status !== 'Sent')
      throw new Problem(
        409,
        status === 'Failed'
          ? 'Gmail declined this email. The draft is still saved.'
          : 'Delivery is uncertain. Check Sent before trying anything else.',
      )
  }
}
