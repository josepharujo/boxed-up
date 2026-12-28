// The months as people write them, in the languages Amazon's Vine and order pages use most.
const MONTHS = [
  'january jan januar jänner jän janvier janv enero ene gennaio gen janeiro januari',
  'february feb februar février févr fevrier fevr febrero febbraio fevereiro fev februari',
  'march mar märz mär mrz maerz mars marzo março marco maart mrt',
  'april apr avril avr abril abr aprile',
  'may mai mayo maggio mag maio mei',
  'june jun juni juin junio giugno giu junho',
  'july jul juli juillet juil julio luglio lug julho',
  'august aug août aout agosto ago augustus',
  'september sep sept septembre septiembre settembre set setembro',
  'october oct oktober okt octobre octubre ottobre ott outubro out',
  'november nov novembre noviembre novembro',
  'december dec dezember dez décembre déc decembre diciembre dic dicembre dezembro',
].map((names) => new Set(names.split(' ')))

/** The number of a month, from 1 to 12, or 0 if it isn't one. */
export const monthNamed = (name: string): number => MONTHS.findIndex((names) => names.has(name.toLowerCase())) + 1
