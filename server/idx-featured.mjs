import { check, recordActivity, transact } from './store.mjs'

// The office keeps only homepage preferences. A saved ID can never bring back a
// listing missing from the current, eligible agent roster.
export function featuredListings(db, items) {
  const row = db.prepare('SELECT revision,preferences FROM idx_featured WHERE id=1').get()
  if (!row) return { items, hidden: [], revision: 0 }
  const { order, hidden } = JSON.parse(row.preferences)
  const active = new Map(items.map((item) => [item.id, item]))
  const arranged = []
  for (const id of order) {
    if (active.has(id)) arranged.push(active.get(id))
    active.delete(id)
  }
  const hide = new Set(hidden)
  return {
    items: [...arranged, ...active.values()],
    hidden: items.filter((item) => hide.has(item.id)).map((item) => item.id),
    revision: row.revision,
  }
}

export function visibleFeatured(db, items) {
  const selection = featuredListings(db, items)
  const hidden = new Set(selection.hidden)
  return selection.items.filter((item) => !hidden.has(item.id))
}

export function saveFeatured(db, actor, items, input) {
  return transact(db, () => {
    const { order, hidden, revision } = input
    check(Object.keys(input).length === 3 && Number.isSafeInteger(revision))
    check(Array.isArray(order) && Array.isArray(hidden))
    check(new Set(order).size === order.length && new Set(hidden).size === hidden.length)
    const active = new Set(items.map((item) => item.id))
    check(
      featuredListings(db, items).revision === revision &&
        order.length === active.size &&
        order.every((id) => active.has(id)),
      'The featured listings changed. Reload them before saving.',
      409,
    )
    check(hidden.every((id) => active.has(id)))
    db.prepare('INSERT OR REPLACE INTO idx_featured(id,revision,preferences) VALUES(1,?,?)').run(
      revision + 1,
      JSON.stringify({ order, hidden }),
    )
    recordActivity(db, actor, 'Updated featured listings')
    return featuredListings(db, items)
  })
}
