// The resident's bag and their booked drop-offs, kept in this browser only.
import { Arbiter } from "./arbiter.js";
import { CATALOG, CONDITIONS, kindOf } from "./catalog.js";

const KEY = "setor.v1";
const MAX_KG = 500;

/**
 * Today's date in Jakarta, YYYY-MM-DD.
 *
 * :param now: The moment, for tests.
 * :return: The date.
 */
export function todayIn(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * The bag and the saved drop-offs, with checks, saved in localStorage when it exists.
 */
export class BagStore {
  /**
   * :param storage: A Storage-like object, or null to keep everything in memory.
   */
  constructor(storage = null) {
    this.storage = storage;
    this.version = 0;
    this.items = [];
    this.dropoffs = [];
    this.terms = { minTotal: null, latestDate: null, maxKm: null };
    this.comparison = null;
    this.load();
  }

  load() {
    try {
      const saved = JSON.parse(this.storage?.getItem(KEY) ?? "null");
      if (saved && Array.isArray(saved.items)) {
        this.items = saved.items.filter((item) => kindOf(item.id));
        this.dropoffs = Array.isArray(saved.dropoffs) ? saved.dropoffs : [];
        // Old terms whose day has passed are dropped, not kept as an error.
        const terms = Arbiter.check(saved.terms ?? {}, todayIn());
        if (terms.ok) {
          this.terms = terms.terms;
        }
      }
    } catch {
      // A broken save starts an empty bag.
    }
  }

  save() {
    this.version += 1;
    try {
      this.storage?.setItem(KEY, JSON.stringify({ items: this.items, dropoffs: this.dropoffs, terms: this.terms }));
    } catch {
      // Private mode: the bag stays for this visit.
    }
  }

  /**
   * Check a bag without saving it.
   *
   * :param items: A list of {id, kg, condition}.
   * :return: {ok: true, items} with clean values, or {ok: false, reason}.
   */
  static check(items) {
    if (!Array.isArray(items)) {
      return { ok: false, reason: "The bag must be a list of items." };
    }
    const seen = new Set();
    const clean = [];
    for (const item of items) {
      const kind = kindOf(item.id);
      if (!kind) {
        return { ok: false, reason: "One of the kinds is not a recyclable this site knows. Use the ids from its price list." };
      }
      if (seen.has(item.id)) {
        return { ok: false, reason: `${kind.name} is listed twice. Add the weights together.` };
      }
      seen.add(item.id);
      const kg = Math.round(Number(item.kg) * 10) / 10;
      if (!Number.isFinite(kg) || kg <= 0 || kg > MAX_KG) {
        return { ok: false, reason: `The weight of ${kind.name} must be more than 0 and at most ${MAX_KG} kg.` };
      }
      const condition = item.condition ?? "clean";
      if (!CONDITIONS.includes(condition)) {
        return { ok: false, reason: 'Condition must be "clean" or "mixed".' };
      }
      clean.push({ id: item.id, kg, condition });
    }
    return { ok: true, items: clean };
  }

  /**
   * Replace the bag. The resident can change it back on the page.
   *
   * :param items: The new bag.
   * :return: {ok: true, bag, version} or {ok: false, reason}.
   */
  setBag(items) {
    const check = BagStore.check(items);
    if (!check.ok) {
      return check;
    }
    this.items = CATALOG.map((kind) => check.items.find((item) => item.id === kind.id)).filter(Boolean);
    this.save();
    return { ok: true, bag: this.describe(), version: this.version };
  }

  /**
   * The bag with names, in catalog order.
   *
   * :return: A list of {id, name, local, kg, condition}.
   */
  describe() {
    return this.items.map((item) => ({ ...item, name: kindOf(item.id).name, local: kindOf(item.id).local }));
  }

  /**
   * Replace the resident's terms. They stay in this browser: no waste bank sees them.
   *
   * :param terms: {minTotal, latestDate, maxKm}; a missing or null term means any.
   * :param today: Today, YYYY-MM-DD.
   * :return: {ok: true, terms} or {ok: false, reason}.
   */
  setTerms(terms, today = todayIn()) {
    const check = Arbiter.check(terms, today);
    if (!check.ok) {
      return check;
    }
    this.terms = check.terms;
    this.save();
    return { ok: true, terms: this.terms };
  }

  /**
   * Save a booked drop-off that a waste bank confirmed.
   *
   * :param dropoff: {bank, code, date, opens, closes, estimateText, page}.
   * :return: {ok: true, dropoffs} or {ok: false, reason}.
   */
  saveDropoff(dropoff) {
    if (!/^[A-Z]{2}-[A-Z0-9]{2,10}$/.test(String(dropoff.code))) {
      return { ok: false, reason: "That is not a booking code a Bazaar waste bank gives, such as ML-4K21." };
    }
    if (this.dropoffs.some((saved) => saved.code === dropoff.code)) {
      return { ok: true, dropoffs: this.dropoffs, note: "Already saved." };
    }
    this.dropoffs.unshift({
      bank: String(dropoff.bank).slice(0, 80),
      code: dropoff.code,
      date: dropoff.date,
      hours: dropoff.opens && dropoff.closes ? `${dropoff.opens}–${dropoff.closes}` : "",
      estimateText: String(dropoff.estimateText ?? "").slice(0, 20),
      page: /^https?:\/\//.test(dropoff.page ?? "") ? dropoff.page : "",
    });
    this.save();
    return { ok: true, dropoffs: this.dropoffs };
  }

  /**
   * Forget a saved drop-off. It stays booked at the waste bank.
   *
   * :param code: The booking code.
   * :return: {ok: true, dropoffs} or {ok: false, reason}.
   */
  forgetDropoff(code) {
    const before = this.dropoffs.length;
    this.dropoffs = this.dropoffs.filter((saved) => saved.code !== code);
    if (this.dropoffs.length === before) {
      return { ok: false, reason: `No saved drop-off has the code ${code}.` };
    }
    this.save();
    return { ok: true, dropoffs: this.dropoffs };
  }
}
