import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash, ECDH } from 'node:crypto'
import { check, transact, topics } from './store.mjs'
import { centralInstant } from '../src/desk/schedule.ts'
import { installSchedule, scheduleData } from './schedule.mjs'
import { installPartners, partnerList } from './partners.mjs'
import { stages, intents, sides, sources, tasks, touches, dayOf, dotloopUrl } from '../src/desk/model.ts'
import { steps, sameView } from '../src/desk/scouting.ts'
import { forgetScoutContact, installResearch, savedSites, saveResearch } from './scout.mjs'
import { clientRoles, quoteLimit, nameLimit, cityLimit, hasContactDetails } from '../src/testimonials.ts'
import atlas from './scout-data/nixa.json' with { type: 'json' }

export function clients(path = ':memory:') {
  const db = new DatabaseSync(path)
  db.exec(
    'PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;PRAGMA trusted_schema=OFF',
  )
  const version = db.prepare('PRAGMA user_version').get().user_version
  check(version <= 1, 'Unknown contacts database version')
  if (!version)
    transact(db, () =>
      db.exec(`
 CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,source TEXT NOT NULL,medium TEXT NOT NULL,campaign TEXT NOT NULL,created TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1) STRICT;
 CREATE INDEX people_email ON people(email);
 CREATE INDEX people_phone ON people(phone);
 CREATE TABLE deals(id INTEGER PRIMARY KEY AUTOINCREMENT,person INTEGER NOT NULL REFERENCES people ON DELETE CASCADE,side TEXT NOT NULL,stage TEXT NOT NULL,property TEXT NOT NULL,value INTEGER,gross INTEGER,split INTEGER NOT NULL DEFAULT 0,referral INTEGER NOT NULL DEFAULT 0,fees INTEGER NOT NULL DEFAULT 0,closeDate TEXT NOT NULL DEFAULT '',paid TEXT NOT NULL DEFAULT '',created TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1) STRICT;
 CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT,person INTEGER NOT NULL REFERENCES people ON DELETE CASCADE,kind TEXT NOT NULL,body TEXT NOT NULL,byName TEXT NOT NULL,created TEXT NOT NULL,due TEXT NOT NULL DEFAULT '',done TEXT NOT NULL DEFAULT '') STRICT;
 CREATE INDEX events_person ON events(person,id);
 CREATE TRIGGER update_person AFTER INSERT ON events BEGIN UPDATE people SET revision=revision+1 WHERE id=NEW.person; END;
 CREATE TABLE receipts(id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,person INTEGER REFERENCES people ON DELETE SET NULL,created TEXT NOT NULL,consent TEXT NOT NULL,summary INTEGER NOT NULL,financial INTEGER NOT NULL) STRICT;
 CREATE TABLE spend(id INTEGER PRIMARY KEY AUTOINCREMENT,source TEXT NOT NULL,campaign TEXT NOT NULL,day TEXT NOT NULL,cents INTEGER NOT NULL,UNIQUE(source,campaign,day)) STRICT;
 CREATE TABLE media(id TEXT PRIMARY KEY,at INTEGER NOT NULL,bytes BLOB NOT NULL) STRICT;
 CREATE TABLE stories(id INTEGER PRIMARY KEY AUTOINCREMENT,deal INTEGER UNIQUE NOT NULL REFERENCES deals ON DELETE CASCADE,title TEXT NOT NULL,city TEXT NOT NULL,kind TEXT NOT NULL,description TEXT NOT NULL,photo TEXT NOT NULL REFERENCES media, published INTEGER NOT NULL,revision INTEGER NOT NULL DEFAULT 1) STRICT;
 CREATE TABLE log(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,at TEXT NOT NULL) STRICT;
 CREATE TABLE subscriptions(id INTEGER PRIMARY KEY AUTOINCREMENT,actor TEXT NOT NULL,endpoint TEXT NOT NULL UNIQUE,auth TEXT NOT NULL,p256dh TEXT NOT NULL) STRICT;
 CREATE TABLE alerts(actor TEXT PRIMARY KEY,emailOn INTEGER NOT NULL) STRICT;
 INSERT INTO alerts VALUES ('Russ',1),('Danny',0);
 CREATE TABLE outbox(id INTEGER PRIMARY KEY AUTOINCREMENT,receipt TEXT NOT NULL REFERENCES receipts ON DELETE CASCADE,actor TEXT NOT NULL,channel TEXT NOT NULL,device INTEGER REFERENCES subscriptions ON DELETE CASCADE,state TEXT NOT NULL DEFAULT 'waiting',attempts INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL,updated INTEGER NOT NULL) STRICT;
 CREATE INDEX jobsDue ON outbox(state,next);
 CREATE TABLE delivery(id INTEGER PRIMARY KEY CHECK(id=1),lastRun INTEGER NOT NULL,publicKey TEXT NOT NULL,russEmail INTEGER NOT NULL,dannyEmail INTEGER NOT NULL) STRICT;
 PRAGMA user_version=1;
 `),
    )
  // Additive and compatible with the original office and alert sender. A loop view belongs
  // to the staff member who saved it, even when both staff members share the same deal.
  db.exec(`CREATE TABLE IF NOT EXISTS deal_loops(
    deal INTEGER NOT NULL REFERENCES deals ON DELETE CASCADE,
    actor TEXT NOT NULL, url TEXT NOT NULL, PRIMARY KEY(deal,actor)
  ) STRICT`)
  // Research is shared by the office but never counted as an inquiry or a deal.
  db.exec(`CREATE TABLE IF NOT EXISTS scout_sites(
    id INTEGER PRIMARY KEY AUTOINCREMENT, street TEXT NOT NULL, x INTEGER, y INTEGER,
    title TEXT NOT NULL, step TEXT NOT NULL, due TEXT NOT NULL, notes TEXT NOT NULL,
    person INTEGER REFERENCES people ON DELETE SET NULL, done INTEGER NOT NULL CHECK(done IN (0,1)),
    actor TEXT NOT NULL, updated TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
    CHECK((x IS NULL AND y IS NULL) OR (street <> '' AND x IS NOT NULL AND y IS NOT NULL
      AND x BETWEEN 0 AND 1000 AND y BETWEEN 0 AND 1000))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS scout_location ON scout_sites(street,ifnull(x,-1),ifnull(y,-1)) WHERE street <> '';
  CREATE TRIGGER IF NOT EXISTS scout_unlink BEFORE DELETE ON people BEGIN
    UPDATE scout_sites SET person=NULL, revision=revision+1 WHERE person=OLD.id;
  END;`)
  // Quotes have their own public attribution. Never derive a name, address,
  // financing story or endorsement from an inquiry or a closed deal.
  db.exec(`CREATE TABLE IF NOT EXISTS testimonials(
    id INTEGER PRIMARY KEY AUTOINCREMENT, quote TEXT NOT NULL, byline TEXT NOT NULL,
    city TEXT NOT NULL, role TEXT NOT NULL, position INTEGER, approvedBy TEXT, approvedAt TEXT,
    revision INTEGER NOT NULL DEFAULT 1,
    CHECK ((position IS NULL AND approvedBy IS NULL AND approvedAt IS NULL) OR
           (position IS NOT NULL AND position > 0 AND approvedBy IS NOT NULL AND approvedAt IS NOT NULL))
  ) STRICT`)
  installResearch(db)
  installPartners(db)
  installSchedule(db)
  return db
}
const id = (db, table, i) => {
  check(Number.isSafeInteger(i))
  const row = db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(i)
  check(row, 'This record is no longer available.', 404)
  return row
}
const current = (db, table, b) => {
  const row = id(db, table, b.id)
  check(row.revision === b.revision, 'This record changed. Reopen it to review the latest version.', 409)
  return row
}
function text(value, max, required = false) {
  const s = value ?? ''
  check(
    typeof s === 'string' &&
      s.trim().length <= max &&
      (!required || s.trim().length) &&
      !/[\x00-\x08\x0b-\x1f\x7f]/.test(s.replaceAll('\r\n', '\n')),
    'Check required fields and text lengths.',
  )
  return s.trim().replaceAll('\r\n', '\n')
}
function date(v, required = false) {
  if (!v && !required) return ''
  check(
    typeof v === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    'Enter a valid date.',
  )
  return v
}
function dueTime(value) {
  const due = text(value, 16, true)
  check(
    /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(due) && date(due.slice(0, 10)),
    'Select a time in Central time.',
  )
  check(
    centralInstant(due.slice(0, 10), due.slice(11)),
    'Choose a valid Central time. That hour is skipped when the clocks change.',
  )
  return due
}
function amount(v) {
  if (v == null) return null
  check(Number.isSafeInteger(v) && v >= 0 && v <= 100000000000, 'Check the dollar amounts.')
  return v
}
function identity(b) {
  const name = text(b.name, 90, true).replace(/\s+/g, ' ')
  const email = text(b.email, 180).toLowerCase()
  const raw = text(b.phone, 32)
  check(!email || /^[^\s@<>?#]+@[^\s@<>?#]+\.[^\s@<>?#]+$/.test(email), 'Check the email address.')
  const phone = raw.replace(/[^0-9]/g, '').replace(/^1(?=\d{10}$)/, '')
  check(!raw || (/^[\d()+\s.-]+$/.test(raw) && /^\d{10}$/.test(phone)), 'Use a 10-digit phone number.')
  check(email || phone, 'Enter an email or phone number.')
  return { name, email, phone }
}
function label(value) {
  const s = text(value, 60)
  check(!s || /^[A-Za-z0-9_.-]+$/.test(s), 'Use letters, numbers, dashes or dots for the campaign.')
  return s
}
const event = (db, person, kind, body, actor, due = '') =>
  db
    .prepare('INSERT INTO events(person,kind,body,byName,created,due) VALUES(?,?,?,?,?,?)')
    .run(person, kind, body, actor, new Date().toISOString(), due)
function log(db, actor, action) {
  db.prepare('INSERT INTO log(actor,action,at) VALUES(?,?,?)').run(actor, action, new Date().toISOString())
}
const matches = (db, who) =>
  db
    .prepare("SELECT * FROM people WHERE (email<>'' AND email=?) OR (phone<>'' AND phone=?)")
    .all(who.email, who.phone)
function newDeal(db, person, side, property, created) {
  return db
    .prepare("INSERT INTO deals(person,side,stage,property,created) VALUES(?,?,'New',?,?)")
    .run(person, side, property, created).lastInsertRowid
}
function contact(db, b, actor, web = false) {
  const { name, email, phone } = identity(b)
  const all = matches(db, { name, email, phone })
  const same = all.length === 1 && all[0].name.toLowerCase() === name.toLowerCase() ? all[0] : null
  if (!web)
    check(
      !all.length,
      'A contact already uses these details. Search their email or phone to add a new deal.',
      409,
    )
  // Only append incoming messages. A visitor must never change an existing person's profile or contact preferences.
  const existing = same && (!email || same.email === email) && (!phone || same.phone === phone) ? same : null
  const created = new Date().toISOString()
  const tags = new Map([
    ['google', 'Google'],
    ['facebook', 'Facebook'],
    ['fb', 'Facebook'],
    ['instagram', 'Instagram'],
    ['ig', 'Instagram'],
  ])
  const source = web ? tags.get(label(b.source).toLowerCase()) || 'Website' : b.source
  check(sources.includes(source) && intents.includes(b.intent), 'Select a source and an interest.')
  const campaign = label(b.campaign),
    medium = label(b.medium)
  const person =
    existing?.id ??
    db
      .prepare('INSERT INTO people(name,email,phone,source,medium,campaign,created) VALUES(?,?,?,?,?,?,?)')
      .run(name, email, phone, source, medium, campaign, created).lastInsertRowid
  const property = text(b.property, 200)
  const active = db
    .prepare("SELECT side FROM deals WHERE person=? AND stage NOT IN ('Closed','Lost','Archived')")
    .all(person)
  for (const side of b.intent === 'Both' ? ['Buyer', 'Seller'] : [b.intent]) {
    if (!active.some((d) => d.side === side || side === 'Unsure'))
      newDeal(db, person, side, property, created)
  }
  const body = [
    web ? text(b.topic, 30, true) : '',
    text(b.message, web ? 600 : 1800, web),
    property ? 'Property · ' + property : '',
    web && b.summary ? text(b.summary, 900) : '',
    web && b.financial ? text(b.financial, 1400) : '',
    web && existing ? [source, medium, campaign].filter(Boolean).join(' / ') : '',
    !existing && all.length ? 'Possible duplicate. Check the contact details.' : '',
  ]
    .filter(Boolean)
    .join('\n')
  event(db, person, web ? 'Inquiry' : 'Lead', body || 'New contact', actor)
  return person
}
export const consentVersion = 'contact-v1'
export function receive(db, b) {
  check(
    Object.keys(b).every((k) =>
      [
        'requestId',
        'name',
        'phone',
        'email',
        'message',
        'topic',
        'property',
        'intent',
        'source',
        'medium',
        'campaign',
        'sharePlan',
        'shareNumbers',
        'summary',
        'financial',
        'consent',
        'company',
      ].includes(k),
    ),
  )
  check(
    typeof b.requestId === 'string' && /^[a-f\d-]{36}$/i.test(b.requestId) && !b.company,
    'Please refresh and try again.',
  )
  check(
    b.consent === consentVersion && topics.includes(b.topic),
    'Check the question and contact permission.',
  )
  check(
    typeof b.sharePlan === 'boolean' &&
      typeof b.shareNumbers === 'boolean' &&
      (!b.summary || b.sharePlan) &&
      (!b.financial || b.shareNumbers),
    'Check the sharing options.',
  )
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(b, Object.keys(b).sort()))
    .digest('hex')
  return transact(db, () => {
    const receipt = db.prepare('SELECT fingerprint FROM receipts WHERE id=?').get(b.requestId)
    if (receipt) {
      check(fingerprint === receipt.fingerprint, 'Your message changed. Please send it again.', 409)
      return { received: true }
    }
    const person = contact(db, b, 'Website', true)
    const now = Date.now()
    db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)').run(
      b.requestId,
      fingerprint,
      person,
      new Date(now).toISOString(),
      b.consent,
      +b.sharePlan,
      +b.shareNumbers,
    )
    db.prepare(
      "INSERT INTO outbox(receipt,actor,channel,device,next,updated) SELECT ?,actor,'push',id,?,? FROM subscriptions",
    ).run(b.requestId, now, now)
    db.prepare(
      "INSERT INTO outbox(receipt,actor,channel,next,updated) SELECT ?,actor,'email',?,? FROM alerts WHERE emailOn=1",
    ).run(b.requestId, now, now)
    log(db, 'Website', 'Inquiry received')
    return { received: true }
  })
}
export function clientVersion(db) {
  return db.prepare('SELECT coalesce(max(id),0) AS version FROM log').get().version
}
export function deskData(db, actor) {
  const service = db.prepare('SELECT * FROM delivery WHERE id=1').get()
  const worker = !!service && service.lastRun > Date.now() - 120000
  const emailOn = !!db.prepare('SELECT emailOn FROM alerts WHERE actor=?').get(actor)?.emailOn
  return {
    sites: savedSites(db),
    partners: partnerList(db, actor),
    schedule: scheduleData(db),
    people: db.prepare('SELECT * FROM people ORDER BY id DESC').all(),
    deals: db
      .prepare(
        'SELECT d.*, l.url AS loopUrl FROM deals d LEFT JOIN deal_loops l ON l.deal=d.id AND l.actor=? ORDER BY d.id DESC',
      )
      .all(actor),
    events: db.prepare('SELECT * FROM events ORDER BY id DESC').all(),
    spend: db.prepare('SELECT * FROM spend ORDER BY day DESC,id DESC').all(),
    stories: db
      .prepare('SELECT s.*,d.side FROM stories s JOIN deals d ON d.id=s.deal ORDER BY s.id DESC')
      .all(),
    testimonials: db.prepare('SELECT * FROM testimonials ORDER BY position NULLS LAST, id DESC').all(),
    version: clientVersion(db),
    alerts: {
      worker,
      pushKey: worker ? service.publicKey : '',
      emailReady: worker && !!(actor === 'Russ' ? service.russEmail : service.dannyEmail),
      emailOn,
      devices: db
        .prepare('SELECT endpoint FROM subscriptions WHERE actor=?')
        .all(actor)
        .map((s) => createHash('sha256').update(s.endpoint).digest('hex')),
      failed: db
        .prepare("SELECT count(*) AS n FROM outbox WHERE actor=? AND state='failed' AND updated>?")
        .get(actor, Date.now() - 86400000).n,
    },
  }
}
export function publicTestimonialFeed(db) {
  // Older open tabs require this flag. Never fill empty slots with service examples.
  return { quotes: publicTestimonials(db), examples: false }
}

export function publicTestimonials(db) {
  return db
    .prepare(
      `SELECT quote, byline, city, role FROM testimonials
    WHERE position IS NOT NULL AND approvedAt IS NOT NULL AND approvedBy IS NOT NULL
    ORDER BY position, id`,
    )
    .all()
}

export function publicStories(db) {
  return db
    .prepare(
      "SELECT title,city,kind,description,photo,side FROM stories s JOIN deals d ON d.id=s.deal WHERE s.published=1 AND d.stage='Closed' ORDER BY d.closeDate DESC,s.id DESC",
    )
    .all()
}
export function photoData(db, key, staff) {
  return db
    .prepare(
      "SELECT bytes FROM media WHERE id=? AND (? OR EXISTS(SELECT 1 FROM stories s JOIN deals d ON d.id=s.deal WHERE s.photo=media.id AND s.published=1 AND d.stage='Closed'))",
    )
    .get(key, +staff)?.bytes
}
export function storePhoto(db, data) {
  const key = randomUUID()
  db.prepare('DELETE FROM media WHERE at<? AND id NOT IN (SELECT photo FROM stories)').run(
    Date.now() - 86400000,
  )
  db.prepare('INSERT INTO media VALUES(?,?,?)').run(key, Date.now(), data)
  return { photo: key }
}
function editDeal(db, b, actor) {
  const prior = b.id ? current(db, 'deals', b) : null
  const person = id(db, 'people', prior?.person ?? b.person)
  const property = text(b.property, 200)
  check(sides.includes(b.side) && stages.includes(b.stage), 'Choose a deal type and stage.')
  const value = amount(b.value),
    gross = amount(b.gross),
    split = amount(b.split) ?? 0,
    referral = amount(b.referral) ?? 0,
    fees = amount(b.fees) ?? 0
  const closeDate = date(b.closeDate, b.stage === 'Closed'),
    paid = date(b.paid),
    today = dayOf()
  check(split + referral + fees <= (gross ?? 0), 'Deductions cannot exceed gross commission.')
  check(
    !paid || (b.stage === 'Closed' && gross !== null && paid <= today && paid >= closeDate),
    'Use a payment date from closing through today and enter the gross commission.',
  )
  check(
    b.stage !== 'Closed' || (value && closeDate <= today && b.side !== 'Unsure'),
    'Closing requires a side, final price and closing date through today.',
  )
  const opened = date(b.opened) || (prior && dayOf(prior.created)) || today
  check(
    opened <= today && (!closeDate || opened <= closeDate),
    'The start date must be on or before closing and no later than today.',
  )
  const created = prior && dayOf(prior.created) === opened ? prior.created : opened + 'T12:00:00Z'
  const args = [b.side, b.stage, property, value, gross, split, referral, fees, closeDate, paid, created]
  let deal = prior?.id
  if (prior) {
    const hasStory = db.prepare('SELECT id FROM stories WHERE deal=? AND published=1').get(prior.id)
    check(
      !hasStory || (b.stage === 'Closed' && b.side === prior.side),
      'Unpublish the sold story before reopening or changing sides.',
      409,
    )
    db.prepare(
      'UPDATE deals SET side=?,stage=?,property=?,value=?,gross=?,split=?,referral=?,fees=?,closeDate=?,paid=?,created=?,revision=revision+1 WHERE id=?',
    ).run(...args, prior.id)
  } else {
    deal = db
      .prepare(
        'INSERT INTO deals(side,stage,property,value,gross,split,referral,fees,closeDate,paid,created,person) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(...args, person.id).lastInsertRowid
  }
  if (b.loopUrl != null) {
    if (b.loopUrl === '') db.prepare('DELETE FROM deal_loops WHERE deal=? AND actor=?').run(deal, actor)
    else {
      const url = dotloopUrl(b.loopUrl)
      check(url, 'Paste the address of the loop itself from dotloop.com.')
      db.prepare(
        'INSERT INTO deal_loops(deal,actor,url) VALUES(?,?,?) ON CONFLICT(deal,actor) DO UPDATE SET url=excluded.url',
      ).run(deal, actor, url)
    }
  }
  event(db, person.id, 'Deal', [b.side, property, b.stage].filter(Boolean).join(' · '), actor)
}
function testimonial(db, actor, b) {
  const prior = b.id === undefined ? null : current(db, 'testimonials', b)
  const quote = text(b.quote, quoteLimit, true)
  const byline = text(b.byline, nameLimit)
  // Retain existing attribution when editing a review saved with the old form.
  const city = text(b.city === undefined ? prior?.city : b.city, cityLimit)
  const role = b.role === undefined ? (prior?.role ?? 'Client') : b.role
  check(clientRoles.includes(role), 'Choose a client type.')
  check(!/[\n\t]/.test(byline + city), 'Use one line for the name and city.')
  check(typeof b.publish === 'boolean', 'Choose whether to publish this review.')
  if (b.publish) {
    check(byline.length, 'Enter a client name or initials.')
    check(b.approved === true, 'Confirm the client approved the review and displayed name.')
    check(
      !hasContactDetails([quote, byline, city].join(' ')),
      'Remove email addresses, links and phone numbers before publishing.',
    )
  }
  const position = b.publish
    ? (prior?.position ??
      db.prepare('SELECT coalesce(max(position),0)+1 AS next FROM testimonials').get().next)
    : null
  const fields = [
    quote,
    byline,
    city,
    role,
    position,
    b.publish ? actor : null,
    b.publish ? new Date().toISOString() : null,
  ]
  if (prior) {
    db.prepare(
      `UPDATE testimonials SET quote=?,byline=?,city=?,role=?,position=?,approvedBy=?,approvedAt=?,
      revision=revision+1 WHERE id=?`,
    ).run(...fields, prior.id)
  } else {
    db.prepare(
      `INSERT INTO testimonials(quote,byline,city,role,position,approvedBy,approvedAt)
      VALUES(?,?,?,?,?,?,?)`,
    ).run(...fields)
  }
}

function moveTestimonial(db, b) {
  const row = current(db, 'testimonials', b)
  check(row.position !== null)
  if (b.direction === 'first') {
    const first = db
      .prepare('SELECT id,position FROM testimonials WHERE position IS NOT NULL ORDER BY position LIMIT 1')
      .get()
    check(first.id === b.neighbor && first.id !== row.id, 'The order changed. Check the updated list.', 409)
    db.prepare(
      'UPDATE testimonials SET position=CASE WHEN id=? THEN ? ELSE position+1 END, revision=revision+1 WHERE position<=?',
    ).run(row.id, first.position, row.position)
    return
  }
  check(b.direction === 'up' || b.direction === 'down')
  const neighbor = db
    .prepare(
      b.direction === 'up'
        ? 'SELECT id,position FROM testimonials WHERE position < ? ORDER BY position DESC LIMIT 1'
        : 'SELECT id,position FROM testimonials WHERE position > ? ORDER BY position LIMIT 1',
    )
    .get(row.position)
  check(neighbor && neighbor.id === b.neighbor, 'The order changed. Check the updated list.', 409)
  db.prepare(
    `UPDATE testimonials SET position=CASE WHEN id=? THEN ? ELSE ? END,
    revision=revision+1 WHERE id IN (?,?)`,
  ).run(row.id, neighbor.position, row.position, row.id, neighbor.id)
}

function story(db, b) {
  const prior = b.id ? current(db, 'stories', b) : null
  const deal = id(db, 'deals', prior?.deal ?? b.deal)
  check(deal.stage === 'Closed', 'Choose a closed transaction.')
  const photo = text(b.photo, 36, true)
  check(!!db.prepare('SELECT 1 FROM media WHERE id=?').get(photo), 'Add an approved property photo.')
  const args = [
    text(b.title, 90, true),
    text(b.city, 60, true),
    text(b.kind, 45, true),
    text(b.description, 800, true),
    photo,
  ]
  check(
    typeof b.published === 'boolean' && (!b.published || b.approved === true),
    'Confirm permission before publishing.',
  )
  if (prior)
    db.prepare(
      'UPDATE stories SET title=?,city=?,kind=?,description=?,photo=?,published=?,revision=revision+1 WHERE id=?',
    ).run(...args, +b.published, prior.id)
  else {
    check(
      !db.prepare('SELECT 1 FROM stories WHERE deal=?').get(deal.id),
      'This deal already has a story.',
      409,
    )
    db.prepare(
      'INSERT INTO stories(title,city,kind,description,photo,published,deal) VALUES(?,?,?,?,?,?,?)',
    ).run(...args, +b.published, deal.id)
  }
  if (prior && prior.photo !== photo)
    db.prepare('DELETE FROM media WHERE id=? AND NOT EXISTS(SELECT 1 FROM stories WHERE photo=?)').run(
      prior.photo,
      prior.photo,
    )
}
const allowedPush =
  /^(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)$/
export function validPush(url) {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.hash &&
      allowedPush.test(u.hostname) &&
      u.pathname.length > 1
    )
  } catch {
    return false
  }
}
function subscribe(db, b, actor) {
  const endpoint = text(b.endpoint, 1024, true)
  check(validPush(endpoint), 'This browser does not support these notifications.')
  if (b.remove) {
    db.prepare('DELETE FROM subscriptions WHERE actor=? AND endpoint=?').run(actor, endpoint)
    return
  }
  const auth = text(b.keys?.auth, 32, true),
    key = text(b.keys?.p256dh, 96, true)
  check(/^[\w-]{22}$/.test(auth) && /^[\w-]{87}$/.test(key) && Buffer.from(key, 'base64url')[0] === 4)
  try {
    ECDH.convertKey(Buffer.from(key, 'base64url'), 'prime256v1')
  } catch {
    check(false, 'Invalid notification key.')
  }
  db.prepare('DELETE FROM subscriptions WHERE endpoint=?').run(endpoint)
  check(
    db.prepare('SELECT count(*) AS n FROM subscriptions WHERE actor=?').get(actor).n < 10,
    'Device limit reached.',
  )
  db.prepare('INSERT INTO subscriptions(actor,endpoint,auth,p256dh) VALUES(?,?,?,?)').run(
    actor,
    endpoint,
    auth,
    key,
  )
}
function saveSite(db, actor, b) {
  const original = b.id === undefined ? null : current(db, 'scout_sites', b)
  const { street, x, y, step, done, person } = b
  check(street === '' || atlas.streets.some((s) => s.id === street), 'Choose a street on the map.')
  const whole = x === null && y === null
  check(
    whole || (street && [x, y].every((n) => Number.isInteger(n) && n >= 0 && n <= 1000)),
    'Choose a point on the map.',
  )
  check(
    !original || (original.street === street && original.x === x && original.y === y),
    'Save a new site to move a pin.',
  )
  check(steps.includes(step) && typeof done === 'boolean' && typeof b.due === 'string')
  if (person !== null) id(db, 'people', person)
  const title = text(b.title, 100, true).replace(/\s+/g, ' ')
  const fields = [
    title,
    step,
    date(b.due),
    text(b.notes, 1000),
    person,
    +done,
    actor,
    new Date().toISOString(),
  ]
  if (original) {
    db.prepare(
      'UPDATE scout_sites SET title=?,step=?,due=?,notes=?,person=?,done=?,actor=?,updated=?,revision=revision+1 WHERE id=?',
    ).run(...fields, original.id)
    saveResearch(db, original.id, b)
  } else {
    check(b.revision === undefined)
    const duplicate =
      street &&
      (whole
        ? db.prepare('SELECT 1 FROM scout_sites WHERE street=? AND x IS NULL').get(street)
        : db
            .prepare('SELECT street FROM scout_sites WHERE x=? AND y=?')
            .all(x, y)
            .some((s) => sameView(atlas, street, s.street)))
    check(!duplicate, 'This location is already saved. Open it in Saved to update it.', 409)
    const result = db
      .prepare(
        'INSERT INTO scout_sites(street,x,y,title,step,due,notes,person,done,actor,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(street, x, y, ...fields)
    saveResearch(db, result.lastInsertRowid, b)
  }
}
export function changeClients(db, actor, action, b) {
  return transact(db, () => {
    if (action === 'site') saveSite(db, actor, b)
    else if (action === 'remove-site') {
      const site = current(db, 'scout_sites', b)
      db.prepare('DELETE FROM scout_sites WHERE id=?').run(site.id)
    } else if (action === 'disable-push') db.prepare('DELETE FROM subscriptions WHERE actor=?').run(actor)
    else if (action === 'person') {
      if (!b.id) contact(db, b, actor)
      else {
        const old = current(db, 'people', b)
        const who = identity(b)
        check(
          !matches(db, who).some(
            (p) =>
              p.id !== old.id &&
              ((p.email && p.email === who.email && who.email !== old.email) ||
                (p.phone && p.phone === who.phone && who.phone !== old.phone)),
          ),
          'Those details belong to another contact.',
          409,
        )
        check(sources.includes(b.source))
        db.prepare(
          'UPDATE people SET name=?,email=?,phone=?,source=?,campaign=?,revision=revision+1 WHERE id=?',
        ).run(who.name, who.email, who.phone, b.source, label(b.campaign), old.id)
        event(db, old.id, 'Contact', 'Contact details updated', actor)
      }
    } else if (action === 'deal') editDeal(db, b, actor)
    else if (action === 'activity') {
      const person = id(db, 'people', b.person)
      check(['Note', 'Replied', ...touches, ...tasks].includes(b.kind))
      const scheduled = tasks.includes(b.kind)
      const due = scheduled ? dueTime(b.due) : ''
      event(db, person.id, b.kind, text(b.body, 1800, b.kind === 'Note'), actor, due)
    } else if (action === 'reschedule' || action === 'cancel') {
      const task = id(db, 'events', b.id)
      check(
        task.due && !task.done && task.due === b.original,
        'This task changed. Check the latest schedule.',
        409,
      )
      if (action === 'reschedule') {
        const due = dueTime(b.due)
        db.prepare('UPDATE events SET due=? WHERE id=?').run(due, task.id)
        event(
          db,
          task.person,
          'Rescheduled',
          task.kind + ' · ' + task.due.replace('T', ' ') + ' → ' + due.replace('T', ' ') + ' CT',
          actor,
        )
      } else {
        db.prepare("UPDATE events SET kind='Canceled',done=? WHERE id=?").run(
          new Date().toISOString(),
          task.id,
        )
        event(db, task.person, 'Canceled', task.kind + ' · ' + task.due.replace('T', ' ') + ' CT', actor)
      }
    } else if (action === 'complete') {
      const task = id(db, 'events', b.id)
      check(
        task.due && !task.done && (!b.original || task.due === b.original),
        'This task has changed. Check the latest schedule.',
        409,
      )
      db.prepare('UPDATE events SET done=? WHERE id=?').run(new Date().toISOString(), task.id)
      event(db, task.person, 'Completed', task.kind + ' · ' + task.body, actor)
    } else if (action === 'spend') {
      check(
        sources.includes(b.source) && date(b.day, true) && b.day <= dayOf() && amount(b.cents) > 0,
        'Use a positive amount and a date through today.',
      )
      const campaign = label(b.campaign)
      check(
        !db
          .prepare('SELECT 1 FROM spend WHERE day=? AND source=? AND campaign=?')
          .get(b.day, b.source, campaign),
        'Spend already entered. Remove it before entering a corrected total.',
        409,
      )
      db.prepare('INSERT INTO spend(source,campaign,day,cents) VALUES(?,?,?,?)').run(
        b.source,
        campaign,
        b.day,
        b.cents,
      )
    } else if (action === 'remove-spend') {
      check(Number.isSafeInteger(b.id) && db.prepare('DELETE FROM spend WHERE id=?').run(b.id).changes)
    } else if (action === 'testimonial') testimonial(db, actor, b)
    else if (action === 'move-testimonial') moveTestimonial(db, b)
    else if (action === 'hide-testimonial') {
      const row = current(db, 'testimonials', b)
      check(row.position !== null, 'This review is already private.')
      db.prepare(
        `UPDATE testimonials SET position=NULL,approvedBy=NULL,approvedAt=NULL,
        revision=revision+1 WHERE id=?`,
      ).run(row.id)
    } else if (action === 'remove-testimonial') {
      const row = current(db, 'testimonials', b)
      check(row.position === null, 'Hide the review before deleting it.')
      db.prepare('DELETE FROM testimonials WHERE id=?').run(row.id)
    } else if (action === 'story') story(db, b)
    else if (action === 'push') subscribe(db, b, actor)
    else if (action === 'email') {
      check(typeof b.on === 'boolean')
      db.prepare('UPDATE alerts SET emailOn=? WHERE actor=?').run(+b.on, actor)
      if (!b.on)
        db.prepare("DELETE FROM outbox WHERE actor=? AND channel='email' AND state='waiting'").run(actor)
    } else if (action === 'forget') {
      const person = current(db, 'people', b)
      check(
        !db.prepare("SELECT 1 FROM deals WHERE person=? AND stage='Closed'").get(person.id),
        'A closed transaction is attached. Review record retention before removal.',
      )
      db.prepare('DELETE FROM receipts WHERE person=?').run(person.id)
      forgetScoutContact(db, person)
      db.prepare('DELETE FROM people WHERE id=?').run(person.id)
    } else check(false, 'Missing route.', 404)
    log(db, actor, action)
  })
}
