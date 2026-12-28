/** Texts and buttons that lie on top of each other or stick out of the screen. */
export const overlaps = (page) => page.evaluate(() => {
  const isSeen = (one) => { for (let up = one; up; up = up.parentElement) { const { visibility, opacity, display } = getComputedStyle(up); if (visibility === 'hidden' || display === 'none' || Number(opacity) < 0.05) return false } return true }
  const all = [...document.querySelectorAll('.copy p, .copy .small, .tag, .facts .pop, .guess, .show button')].filter((one) => !one.closest('.copies') && isSeen(one)).flatMap((one) => {
    const what = one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 30)
    if (one.matches('button, .tag, .facts .pop')) return [{ what, ...one.getBoundingClientRect().toJSON() }]
    // Only the letters that can be seen, without the empty space above and below them.
    const texts = document.createTreeWalker(one, NodeFilter.SHOW_TEXT), found = []
    while (texts.nextNode()) {
      const range = document.createRange(), size = parseFloat(getComputedStyle(texts.currentNode.parentElement).fontSize)
      range.selectNodeContents(texts.currentNode)
      if (isSeen(texts.currentNode.parentElement)) for (const { left, top, right, bottom } of range.getClientRects()) if (right - left > 1) found.push({ what, left, right, top: top + size * 0.28, bottom: bottom - size * 0.16 })
    }
    return found
  }), bad = new Set()
  for (const [i, a] of all.entries()) {
    if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) bad.add(`${a.what} sticks out of the screen`)
    for (const b of all.slice(i + 1)) if (a.what !== b.what && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.add(`${a.what} / ${b.what}`)
  }
  return [...bad]
})
