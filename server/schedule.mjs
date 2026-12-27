import { check, transact } from './store.mjs'
import {
  calendarKinds,
  repeats,
  reminders,
  validTime,
  validDay,
  centralInstant,
  occurs,
} from '../src/desk/schedule.ts'

export function installSchedule(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS office_schedule (
      id INTEGER PRIMARY KEY AUTOINCREMENT, revision INTEGER NOT NULL DEFAULT 1,
      kind TEXT NOT NULL, title TEXT NOT NULL, day TEXT NOT NULL, time TEXT NOT NULL,
      duration INTEGER NOT NULL, repeat TEXT NOT NULL, until TEXT NOT NULL, reminder INTEGER NOT NULL,
      location TEXT NOT NULL, notes TEXT NOT NULL, amount INTEGER,
      person INTEGER REFERENCES people ON DELETE CASCADE,
      partner INTEGER REFERENCES partners ON DELETE CASCADE,
      actor TEXT NOT NULL, CHECK(person IS NULL OR partner IS NULL)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS office_calendar_log (
      account TEXT PRIMARY KEY, lastSync TEXT NOT NULL, lastResult TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS office_marks (
      entry INTEGER NOT NULL REFERENCES office_schedule ON DELETE CASCADE,
      day TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Done','Skipped')),
      PRIMARY KEY (entry,day)
    ) STRICT;
  `)
}

export function scheduleData(db) {
  return {
    entries: db.prepare('SELECT * FROM office_schedule ORDER BY day,id').all(),
    marks: db.prepare('SELECT * FROM office_marks').all(),
  }
}
function field(s, max, lines = false) {
  check(
    typeof s === 'string' &&
      s.length <= max &&
      !(lines ? /[\x00-\x08\x0b-\x1f\x7f]/ : /[\x00-\x1f\x7f\u2028\u2029]/).test(s),
    'Check the title, location and notes.',
  )
  return s.trim()
}
function values(db, actor, b) {
  const { kind, day, time, duration, repeat, until, reminder, amount, person, partner } = b
  const title = field(b.title, 120)
  check(title && calendarKinds.includes(kind), 'Choose an event type and enter a title.')
  check(validDay(day) && (time === '' || validTime(time)), 'Select a date and time.')
  check(
    !time || centralInstant(day, time),
    'This Central time is skipped when the clocks change. Choose a different time.',
  )
  check(
    time ? Number.isSafeInteger(duration) && duration >= 5 && duration <= 1440 : duration === 0,
    'Use a duration between 5 minutes and 24 hours.',
  )
  check(
    repeats.includes(repeat) && (until === '' || (repeat !== 'Once' && validDay(until) && until >= day)),
    'Choose an end date on or after the start date.',
  )
  check(reminders.includes(reminder), 'Choose a reminder.')
  check(
    amount === null ||
      (['Advertising', 'Payment', 'Subscription'].includes(kind) &&
        Number.isSafeInteger(amount) &&
        amount >= 0 &&
        amount <= 100000000000),
    'Check the dollar amount.',
  )
  check(person === null || partner === null, 'Choose a lead or a partner.')
  check(
    person === null ||
      (Number.isSafeInteger(person) && db.prepare('SELECT 1 FROM people WHERE id=?').get(person)),
    'This lead is no longer available.',
  )
  check(
    partner === null ||
      (Number.isSafeInteger(partner) && db.prepare('SELECT 1 FROM partners WHERE id=?').get(partner)),
    'This business is no longer available.',
  )
  return [
    kind,
    title,
    day,
    time,
    duration,
    repeat,
    until,
    reminder,
    field(b.location, 180),
    field(b.notes, 1200, true),
    amount,
    person,
    partner,
    actor,
  ]
}
export function changeSchedule(db, actor, action, b) {
  return transact(db, () => {
    if (action === 'add') {
      check(b.id === undefined && b.revision === undefined)
      db.prepare(
        'INSERT INTO office_schedule(kind,title,day,time,duration,repeat,until,reminder,location,notes,amount,person,partner,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ).run(...values(db, actor, b))
    } else {
      check(['edit', 'remove', 'mark'].includes(action), 'Unknown calendar action.', 404)
      check(Number.isSafeInteger(b.id))
      const entry = db.prepare('SELECT * FROM office_schedule WHERE id=?').get(b.id)
      check(entry && b.revision === entry.revision, 'The schedule changed. Reopen this event.', 409)
      if (action === 'remove') {
        db.prepare('DELETE FROM office_schedule WHERE id=?').run(b.id)
      } else if (action === 'edit') {
        const fields = values(db, actor, b)
        if (entry.repeat !== 'Once' || b.repeat !== 'Once') {
          const marks = db.prepare('SELECT day FROM office_marks WHERE entry=?').all(entry.id)
          check(
            marks.every((m) => occurs(b, m.day)),
            'Changing these dates would hide completed or skipped events. End this series and add a new one.',
            409,
          )
        } else if (entry.day !== b.day) {
          db.prepare('UPDATE office_marks SET day=? WHERE entry=?').run(b.day, entry.id)
        }
        db.prepare(
          'UPDATE office_schedule SET kind=?,title=?,day=?,time=?,duration=?,repeat=?,until=?,reminder=?,location=?,notes=?,amount=?,person=?,partner=?,actor=?,revision=revision+1 WHERE id=?',
        ).run(...fields, b.id)
      } else {
        check(validDay(b.day) && occurs(entry, b.day), 'This event is not scheduled on that date.')
        check(
          ['Done', 'Skipped', 'Open'].includes(b.status) &&
            (b.status !== 'Skipped' || entry.repeat !== 'Once'),
        )
        if (b.status === 'Open')
          db.prepare('DELETE FROM office_marks WHERE entry=? AND day=?').run(b.id, b.day)
        else
          db.prepare('INSERT OR REPLACE INTO office_marks(entry,day,status) VALUES(?,?,?)').run(
            b.id,
            b.day,
            b.status,
          )
        db.prepare('UPDATE office_schedule SET revision=revision+1 WHERE id=?').run(b.id)
      }
    }
    db.prepare('INSERT INTO log(actor,action,at) VALUES(?,?,?)').run(
      actor,
      'Calendar ' + action,
      new Date().toISOString(),
    )
  })
}
