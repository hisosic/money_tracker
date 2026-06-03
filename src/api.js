export async function getAssets({ category = 'all', q = '' } = {}) {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (q) params.set('q', q)
  const res = await fetch(`/api/assets?${params.toString()}`)
  if (!res.ok) throw new Error(`assets ${res.status}`)
  return res.json()
}

export async function getSummary() {
  const res = await fetch('/api/summary')
  if (!res.ok) throw new Error(`summary ${res.status}`)
  return res.json()
}
