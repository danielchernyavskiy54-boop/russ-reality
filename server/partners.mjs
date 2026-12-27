import { randomBytes } from 'node:crypto'
import { check, transact } from './store.mjs'
import { guides, stages, inactive } from '../src/desk/partners.ts'

export function installPartners(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS partners(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, contact TEXT NOT NULL,
      email TEXT COLLATE NOCASE UNIQUE NOT NULL, phone TEXT NOT NULL, category TEXT NOT NULL,
      sourceUrl TEXT NOT NULL, campaign TEXT UNIQUE NOT NULL, guide TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'New', due TEXT NOT NULL DEFAULT '', replyDue INTEGER NOT NULL DEFAULT 0,
      subject TEXT NOT NULL, intro TEXT NOT NULL, response TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '',
      revision INTEGER NOT NULL DEFAULT 1, lastAt TEXT NOT NULL DEFAULT ''
    ) STRICT;
    CREATE TABLE IF NOT EXISTS partner_drafts(
      partner INTEGER NOT NULL REFERENCES partners, actor TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(partner,actor)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS partner_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT, partner INTEGER NOT NULL REFERENCES partners, at TEXT NOT NULL,
      kind TEXT NOT NULL, actor TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '',
      mailbox TEXT NOT NULL DEFAULT '', thread TEXT NOT NULL DEFAULT '', remote TEXT NOT NULL DEFAULT '',
      messageId TEXT NOT NULL DEFAULT '', request TEXT UNIQUE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS partner_history ON partner_events(partner,id);
    CREATE UNIQUE INDEX IF NOT EXISTS partner_received ON partner_events(mailbox,remote) WHERE remote <> '';
    CREATE TABLE IF NOT EXISTS partner_referrals(
      person INTEGER PRIMARY KEY REFERENCES people ON DELETE CASCADE, partner INTEGER NOT NULL REFERENCES partners
    ) STRICT;
    CREATE TABLE IF NOT EXISTS partner_stop(email TEXT PRIMARY KEY COLLATE NOCASE, at TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS partner_sync(actor TEXT PRIMARY KEY, lastCheck TEXT NOT NULL) STRICT;
  `)
}

function field(value, max, required = false, lines = false) {
  const s = value ?? ''
  check(
    typeof s === 'string' && s.length <= max && (!required || s.trim()),
    'Check the required fields and lengths.',
  )
  check(
    !(lines ? /[\x00-\x08\x0b-\x1f\x7f]/ : /[\x00-\x1f\x7f\u2028\u2029]/).test(s),
    'Remove invalid characters.',
  )
  return s.trim()
}

export function emailAddress(value) {
  const addr = field(value, 180, true).toLowerCase()
  check(
    /^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(addr),
    'Enter one business email address.',
  )
  return addr
}
function date(value) {
  if (!value) return ''
  const day = field(value, 10)
  check(
    /^\d{4}-\d\d-\d\d$/.test(day) &&
      Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().slice(0, 10) === day,
    'Choose a valid follow-up date.',
  )
  return day
}
function profile(db, b, prior) {
  const email = emailAddress(b.email)
  check(
    !db.prepare('SELECT 1 FROM partners WHERE email=? AND id<>?').get(email, prior?.id ?? 0),
    'That email belongs to a saved business. Open its conversation instead.',
    409,
  )
  check(
    !db.prepare('SELECT 1 FROM partner_stop WHERE email=?').get(email),
    'This address has opted out.',
    409,
  )
  check(typeof b.guide === 'string' && Object.hasOwn(guides, b.guide), 'Select a guide.')
  const url = field(b.sourceUrl, 400)
  if (url)
    check(
      URL.canParse(url) &&
        new URL(url).protocol === 'https:' &&
        !new URL(url).username &&
        !new URL(url).password,
      'Use an HTTPS source link.',
    )
  const phone = field(b.phone, 32)
  check(!phone || /^[0-9+(). x-]+$/i.test(phone), 'Check the phone number.')
  return [field(b.name, 100, true), field(b.contact, 80), email, phone, field(b.category, 60), url, b.guide]
}

function create(db, b, seed = false) {
  const campaign = seed ? field(b.campaign, 60, true) : 'email_' + randomBytes(6).toString('hex')
  check(/^email_[a-z0-9_-]+$/.test(campaign), 'Use a unique partner campaign.')
  return db
    .prepare(
      'INSERT INTO partners(name,contact,email,phone,category,sourceUrl,guide,campaign,subject,intro,response) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    )
    .run(
      ...profile(db, b),
      campaign,
      seed ? field(b.subject, 160, true) : '',
      seed ? field(b.intro, 2000, true, true) : '',
      seed ? field(b.response, 1800, true, true) : '',
    ).lastInsertRowid
}

// Run only from an explicit, local import. Never overwrite a partner on restart.
export function importPartners(db, records) {
  check(Array.isArray(records) && records.length > 0 && records.length <= 100)
  return transact(db, () => {
    let added = 0
    for (const row of records) {
      if (
        db
          .prepare('SELECT 1 FROM partners WHERE campaign=? OR email=?')
          .get(row.campaign, emailAddress(row.email))
      )
        continue
      create(db, row, true)
      added++
    }
    if (added) changed(db, 'Office')
    return added
  })
}
export function changed(db, actor, id) {
  const now = new Date().toISOString()
  if (id) db.prepare('UPDATE partners SET revision=revision+1,lastAt=? WHERE id=?').run(now, id)
  db.prepare('INSERT INTO log(actor,action,at) VALUES(?,?,?)').run(actor, 'Partner update', now)
}
export function partnerNote(db, id, actor, body, kind = 'Update') {
  db.prepare('INSERT INTO partner_events(partner,at,kind,actor,body) VALUES(?,?,?,?,?)').run(
    id,
    new Date().toISOString(),
    kind,
    actor,
    body,
  )
}
export function partnerList(db, actor) {
  const rows = db
    .prepare(
      `SELECT p.id,p.name,p.contact,p.email,p.phone,p.category,p.sourceUrl,p.campaign,p.guide,
    p.stage,p.due,p.revision,p.lastAt,p.owner,p.replyDue,
    EXISTS(SELECT 1 FROM partner_drafts d WHERE d.partner=p.id AND d.actor=?) AS draft,
    (SELECT count(*) FROM partner_events e WHERE e.partner=p.id AND e.kind='Email' AND e.status='Sent') AS sent,
    (SELECT count(*) FROM partner_events e WHERE e.partner=p.id AND e.kind='Reply') AS received,
    coalesce((SELECT status FROM partner_events e WHERE e.partner=p.id AND e.kind='Email' ORDER BY id DESC LIMIT 1),'') AS delivery
    FROM partners p ORDER BY p.id`,
    )
    .all(actor)
  const links = new Map()
  for (const { person, partner } of db.prepare('SELECT * FROM partner_referrals').all()) {
    if (!links.has(partner)) links.set(partner, [])
    links.get(partner).push(person)
  }
  return rows.map((row) => ({
    ...row,
    draft: !!row.draft,
    replyDue: !!row.replyDue,
    referrals: links.get(row.id) || [],
  }))
}
export function partnerDetail(db, actor, id) {
  const p = db.prepare('SELECT revision,subject,intro,response FROM partners WHERE id=?').get(id)
  check(p, 'Business unavailable.', 404)
  return {
    ...p,
    draft:
      db.prepare('SELECT subject,body FROM partner_drafts WHERE partner=? AND actor=?').get(id, actor) ||
      null,
    events: db
      .prepare(
        'SELECT id,kind,at,actor,subject,body,status,address FROM partner_events WHERE partner=? ORDER BY id DESC',
      )
      .all(id),
  }
}

export function currentPartner(db, b) {
  check(Number.isSafeInteger(b.id) && b.id > 0)
  const p = db.prepare('SELECT * FROM partners WHERE id=?').get(b.id)
  check(p && p.revision === b.revision, 'This conversation changed. Reopen it before saving.', 409)
  return p
}

export function suppress(db, p) {
  db.prepare('INSERT OR IGNORE INTO partner_stop VALUES(?,?)').run(p.email, new Date().toISOString())
  db.prepare("UPDATE partners SET stage='Do not contact',due='',replyDue=0 WHERE id=?").run(p.id)
  db.prepare('DELETE FROM partner_drafts WHERE partner=?').run(p.id)
}

export function partnerBusy(db, id) {
  return !!db
    .prepare("SELECT 1 FROM partner_events WHERE partner=? AND status IN ('Sending','Uncertain')")
    .get(id)
}

export function changePartner(db, actor, action, b) {
  return transact(db, () => {
    if (action === 'add') {
      const id = create(db, b)
      partnerNote(db, id, actor, 'Added business')
      changed(db, actor, id)
      return
    }
    const p = currentPartner(db, b)
    const id = p.id
    if (action === 'edit') {
      check(p.stage !== 'Do not contact', 'This address has opted out.', 409)
      const fields = profile(db, b, p)
      check(
        fields[2] === p.email || (!p.owner && !partnerBusy(db, id)),
        'Start a separate conversation for a different email address.',
        409,
      )
      if (fields[2] !== p.email || fields[1] !== p.contact || fields[0] !== p.name) {
        db.prepare("UPDATE partners SET intro='',subject='',response='' WHERE id=?").run(id)
        db.prepare('DELETE FROM partner_drafts WHERE partner=?').run(id)
      }
      db.prepare(
        'UPDATE partners SET name=?,contact=?,email=?,phone=?,category=?,sourceUrl=?,guide=? WHERE id=?',
      ).run(...fields, id)
      partnerNote(db, id, actor, 'Updated contact details')
    } else if (action === 'draft') {
      check(!inactive(p.stage) && !partnerBusy(db, id), 'This conversation is paused.', 409)
      check(!p.owner || p.owner === actor, 'Only the sender can write in this email thread.', 403)
      const subject = field(b.subject, 160, true),
        body = field(b.body, 3200, true, true)
      db.prepare('INSERT OR REPLACE INTO partner_drafts VALUES(?,?,?,?)').run(id, actor, subject, body)
    } else if (action === 'discard') {
      db.prepare('DELETE FROM partner_drafts WHERE partner=? AND actor=?').run(id, actor)
    } else if (action === 'activity') {
      check(['Note', 'Meeting', 'Call'].includes(b.kind))
      partnerNote(db, id, actor, field(b.body, 1800, true, true), b.kind)
    } else if (action === 'plan') {
      check(
        stages.includes(b.stage) && p.stage !== 'Do not contact',
        'This address has opted out or the stage is unavailable.',
        409,
      )
      if (b.stage === 'Do not contact') {
        suppress(db, p)
        partnerNote(db, id, actor, 'Do not contact · email blocked')
      } else {
        check(!partnerBusy(db, id), 'Check the last email before changing its status.', 409)
        const due = inactive(b.stage) ? '' : date(b.due)
        db.prepare('UPDATE partners SET stage=?,due=?,replyDue=? WHERE id=?').run(
          b.stage,
          due,
          inactive(b.stage) ? 0 : p.replyDue,
          id,
        )
        partnerNote(
          db,
          id,
          actor,
          b.stage + (due ? ' · Follow up ' + due : p.due ? ' · Follow-up cleared' : ''),
        )
      }
    } else if (action === 'handled') {
      check(p.replyDue, 'No reply is waiting.', 409)
      db.prepare('UPDATE partners SET replyDue=0 WHERE id=?').run(id)
      partnerNote(db, id, actor, 'Reply handled')
    } else if (action === 'link' || action === 'unlink') {
      check(
        Number.isSafeInteger(b.person) && db.prepare('SELECT 1 FROM people WHERE id=?').get(b.person),
        'Choose an existing lead.',
      )
      if (action === 'link') {
        check(
          !db.prepare('SELECT 1 FROM partner_referrals WHERE person=?').get(b.person),
          'This lead is already linked. Remove the old link first.',
          409,
        )
        db.prepare('INSERT INTO partner_referrals VALUES(?,?)').run(b.person, id)
      } else
        check(
          db.prepare('DELETE FROM partner_referrals WHERE person=? AND partner=?').run(b.person, id).changes,
          'Link unavailable.',
          409,
        )
      partnerNote(db, id, actor, action === 'link' ? 'Linked a referral' : 'Removed a referral link')
    } else check(false, 'Unknown partner action.', 404)
    changed(db, actor, id)
  })
}
