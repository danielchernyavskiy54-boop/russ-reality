// Keep campaign labels in memory for this visit. Never capture click IDs or free text.
const labels: Record<string, string> = {}
export function rememberCampaign(search: string) {
  const params = new URLSearchParams(search)
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const value = params.get(key)
    if (value && /^[a-zA-Z0-9_-]{1,60}$/.test(value)) labels[key.slice(4)] = value
  }
}
export function campaignLabel() {
  return [labels.source, labels.medium, labels.campaign].filter(Boolean).join(' / ')
}
