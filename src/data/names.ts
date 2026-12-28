import type { LineKind } from './types.ts'

// Some lines in Amazon's file aren't things. These rules spot them by name. They were tried on a real file, because
// one word isn't enough: "Fine Tip Markers", "Gift Card Envelopes" and "Cheese Reload Kit" are ordinary things.

const isTopUp = (name: string) =>
  (/\breload\b/i.test(name) && /\bbalance\b|\bgift ?card/i.test(name)) || /^amazon(\.com)? reload\b/i.test(name)
const GIFT_CARD = /\be?-?gift ?cards?\b(?!,? ?(holder|box|envelope|tin|bag|sleeve|display|stand)(e?s)?\b)/i
const FEES = [
  /^(\w+ ){0,2}(bag|bottle|container|delivery|service|recycling|handling) (fee|deposit)s?$/i, // Paper Bag Fee
  /^(crv )*crv( (container|bottle|can|beverage|fee|deposit)s?\b.*)?$/i, // California's bottle deposit
  /^((driver|shopper|delivery|courier) )?tips?$/i,
]

export function kindOf(name: string, department = ''): LineKind | 'top-up' {
  if (isTopUp(name)) return 'top-up'
  if (FEES.some((fee) => fee.test(name))) return 'fee'
  return GIFT_CARD.test(name) || department === 'Ecard Gift Certificate' ? 'gift-card' : 'thing'
}

/** True for something that is sent by email, as long as it has no tracking number. */
export const isEmailed = (kind: LineKind, name: string, department: string): boolean =>
  kind === 'gift-card' || /\bprotection plan\b/i.test(name) || department === 'Software Download'
