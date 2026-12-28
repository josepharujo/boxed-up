import type { Category } from '../types.ts'

/**
 * What Amazon's Department column means for this app. Some departments cover several categories. Then the words in the
 * product name choose between them, and the first one is the answer if they don't say anything.
 * A department that isn't listed here is dropped. Some say too little, such as "Misc.", and in the files of Amazon
 * Business it's the name of a team or a person in the company.
 */
const DEPARTMENTS: Record<string, Category[]> = {
  'Kitchen': ['Home & Kitchen', 'Office'], // Amazon keeps art, craft and sewing supplies here
  'Home': ['Home & Kitchen'],
  'Furniture': ['Home & Kitchen', 'Office'],
  'Major Appliances': ['Home & Kitchen'],
  'Lighting': ['Home & Kitchen'],
  'Lawn & Patio': ['Home & Kitchen', 'Tools'],

  'Grocery': ['Food & Drink', 'Baby'],
  'Gourmet': ['Food & Drink'],
  'Wine': ['Food & Drink'],

  'Electronics': ['Electronics'],
  'Personal Computers': ['Electronics'],
  'Personal Computer': ['Electronics'],
  'Wireless': ['Electronics'],
  'Wireless Phone': ['Electronics'],
  'Wireless Phone Accessory': ['Electronics'],
  'Camera': ['Electronics'],
  'Amazon Devices': ['Electronics'],
  'Software': ['Electronics'],
  'Software Download': ['Electronics'],

  'Health and Beauty': ['Health', 'Beauty', 'Home & Kitchen', 'Baby', 'Food & Drink'],
  'Health & Personal Care': ['Health', 'Beauty', 'Home & Kitchen', 'Baby', 'Food & Drink'],
  'Drugstore': ['Health', 'Beauty', 'Home & Kitchen', 'Baby', 'Food & Drink'],

  'Beauty': ['Beauty', 'Health'],
  'Luxury Beauty': ['Beauty'],
  'Professional Beauty': ['Beauty'],

  'Apparel': ['Clothing', 'Baby'],
  'Shoes': ['Clothing', 'Baby'],
  'Jewelry': ['Clothing'],
  'Watch': ['Clothing'],
  'Luggage': ['Clothing'],

  'Toy': ['Toys & Games', 'Baby'],
  'Toys': ['Toys & Games', 'Baby'],
  'Video Game': ['Toys & Games'],
  'Video Games': ['Toys & Games'],

  'Pet Products': ['Pets'],
  'Pet Supplies': ['Pets'],
  'Baby Product': ['Baby'],
  'Baby': ['Baby'],

  'Tools & Home Improvement': ['Tools', 'Home & Kitchen'],
  'Home Improvement': ['Tools', 'Home & Kitchen'],
  'Tools & Hardware': ['Tools', 'Home & Kitchen'],
  'Tools': ['Tools'],
  'Automotive': ['Tools', 'Electronics'],
  'Industrial': ['Tools', 'Office', 'Health', 'Home & Kitchen'],
  'Business, Industrial, & Scientific Supplies Basic': ['Tools', 'Office', 'Health', 'Home & Kitchen'],

  'Office Product': ['Office'],
  'Office Products': ['Office'],
  'Art and Craft Supply': ['Office', 'Toys & Games'],
  'Art Supplies': ['Office'],

  'Book': ['Books'],
  'Books': ['Books'],
  'Paperback': ['Books'],
  'Hardcover': ['Books'],
  'Board book': ['Books'],
  'Mass Market Paperback': ['Books'],
  'Perfect Paperback': ['Books'],
  'Spiral-bound': ['Books'],
  'Ring-bound': ['Books'],
  'Library Binding': ['Books'],
  'Leather Bound': ['Books'],
  'Pamphlet': ['Books'],
  'Cards': ['Books', 'Toys & Games'],
  'Map': ['Books'],
  'Calendar': ['Office'],

  'Sports': ['Sports & Outdoors'],
  'Outdoors': ['Sports & Outdoors'],
  'Sports & Outdoors': ['Sports & Outdoors'],

  'Music': ['Other'],
  'Audio CD': ['Other'],
  'DVD': ['Other'],
  'Blu-ray': ['Other'],
  'Musical Instruments': ['Other'],
  'Vinyl': ['Other'],
  'Ecard Gift Certificate': ['Other'],
  'Gift Card': ['Other'],
  'Gift Certificate': ['Other'],
}

/** The categories a department can mean, or undefined if it isn't one the app knows. */
export const categoriesIn = (department: string): Category[] | undefined =>
  (Object.hasOwn(DEPARTMENTS, department) ? DEPARTMENTS[department] : undefined)
