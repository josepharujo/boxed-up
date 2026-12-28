/** The address that counts one visit, or nothing if this isn't the website itself. It's put together before any file is
 * added, and it holds only the page's name and the site somebody came from. */
export function visit({ site, host, from }: { site: string; host: string; from: string }): string | null {
  if (!site || host !== 'josepharujo.github.io') return null
  let origin = ''
  try { origin = from ? new URL(from).origin : '' } catch { /* then nobody knows */ }
  return `https://${site}.goatcounter.com/count?${new URLSearchParams({ p: '/boxed-up', ...(origin && !origin.endsWith(host) && { r: origin }) })}`
}
