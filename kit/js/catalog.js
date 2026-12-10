// The shared list of recyclable kinds. Every Bazaar site uses these ids, so a resident's
// bag from one site can be priced by any waste bank without guessing what an item is.
// A waste bank lists the ids it buys, with its own price, in js/bank-data.js.

/**
 * One recyclable kind: a stable id, an English name, the Indonesian name people use at
 * the scale, its group and how to tell it apart.
 */
export const CATALOG = Object.freeze([
  { id: "pet_clear", name: "Clear PET bottles", local: "Botol PET bening", group: "Plastic", hint: "Water and soft-drink bottles, see-through, recycling code 1." },
  { id: "pet_coloured", name: "Coloured PET bottles", local: "Botol PET warna", group: "Plastic", hint: "Green, blue or brown drink bottles, recycling code 1." },
  { id: "cups_pp", name: "Plastic cups", local: "Gelas plastik", group: "Plastic", hint: "Drink cups, recycling code 5 (PP)." },
  { id: "hdpe", name: "Hard plastic (HDPE)", local: "Plastik keras / emberan", group: "Plastic", hint: "Shampoo and detergent bottles, jerrycans, buckets, recycling code 2." },
  { id: "cardboard", name: "Cardboard", local: "Kardus", group: "Paper", hint: "Boxes, flattened. Not waxed or food-soaked." },
  { id: "office_paper", name: "Office paper", local: "Kertas HVS", group: "Paper", hint: "White printing paper and notebooks." },
  { id: "newspaper", name: "Newspaper", local: "Koran", group: "Paper", hint: "Newspapers and magazines." },
  { id: "aluminium_cans", name: "Aluminium cans", local: "Kaleng aluminium", group: "Metal", hint: "Drink cans. A magnet does not stick to them." },
  { id: "iron", name: "Scrap iron", local: "Besi", group: "Metal", hint: "Iron and steel. A magnet sticks to them." },
  { id: "glass_bottles", name: "Glass bottles", local: "Botol kaca", group: "Glass", hint: "Whole bottles, any colour." },
]);

/**
 * How clean an item is when it reaches the scale.
 * "clean": empty, rinsed and dry, sorted by kind. "mixed": still dirty, wet or mixed with
 * other kinds. Waste banks pay less for mixed items, or refuse them.
 */
export const CONDITIONS = Object.freeze(["clean", "mixed"]);

/**
 * Look up one kind by its id.
 *
 * :param id: A catalog id.
 * :return: The kind, or undefined for an unknown id.
 */
export function kindOf(id) {
  return CATALOG.find((kind) => kind.id === id);
}

/**
 * Every catalog id, in catalog order, for input schemas.
 *
 * :return: The ids.
 */
export function catalogIds() {
  return CATALOG.map((kind) => kind.id);
}

/**
 * Lower only the first letter, so names read inside a sentence and PET or HDPE stay
 * in capitals.
 *
 * :param name: A kind's name.
 * :return: Such as "clear PET bottles".
 */
export function lowerFirst(name) {
  return name.charAt(0).toLowerCase() + name.slice(1);
}
