// Everything the app needs to go from files to a finished year. Nothing in this folder knows about the screen.
//
// 1. Read    import.ts opens files with open.ts (zip.ts, csv.ts and excel.ts, which both use tables.ts), recognizes them
//            by columns.ts, and picks up their lines with rows.ts and the read-*.ts files. pile.ts keeps what was read.
// 2. Merge   merge.ts chooses between files (files.ts, reports.ts) and puts each order together (orders.ts, with
//            matching.ts, packages.ts and repeats.ts).
// 3. Sort    As the last step of that, sort.ts guesses categories and private items with the lists in words/.
// 4. Count   count.ts makes the finished year: chosen.ts and coverage.ts say what counts, and days.ts, winners.ts,
//            refunds.ts, receipt.ts and review.ts do the rest.
// 5. Show    show.ts is the only door through which a product name can leave.

export { importFiles, nothingYet, type ImportOptions } from './import.ts'
export { remove } from './pile.ts'
export { merge } from './merge.ts'
export { guessCategory, looksPrivate } from './sort.ts'
export { yearsIn } from './chosen.ts'
export { countYear, usual } from './count.ts'
export { fixItem, openGate } from './show.ts'
export type * from './types.ts'
export { CATEGORIES } from './types.ts'
