// The waste bank's own rules: what it buys and for how much, when it is open, and how a
// drop-off is booked. Plain functions over the bank's data, with no page, so the page,
// the assistant's actions and the bridge that other sites call all follow the same rules.
import { CONDITIONS, kindOf, lowerFirst } from "./catalog.js";

/** The bank's time zone: open days and "today" are worked out in it. */
export const TIME_ZONE = "Asia/Jakarta";

/** The most kilograms of one kind a quote or a booking takes. */
export const MAX_KG = 500;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Today's date in the bank's time zone.
 *
 * :param now: The moment to use, for tests. Defaults to now.
 * :return: The date as YYYY-MM-DD.
 */
export function todayIn(now = new Date()) {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * The time of day in the bank's time zone.
 *
 * :param now: The moment to use, for tests. Defaults to now.
 * :return: The time as HH:MM, 24-hour.
 */
export function timeIn(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
}

/**
 * Add days to a YYYY-MM-DD date.
 *
 * :param date: The date.
 * :param days: Days to add, may be negative.
 * :return: The new date as YYYY-MM-DD.
 */
export function addDays(date, days) {
  const moment = new Date(`${date}T00:00:00Z`);
  moment.setUTCDate(moment.getUTCDate() + days);
  return moment.toISOString().slice(0, 10);
}

/**
 * The weekday of a YYYY-MM-DD date.
 *
 * :param date: The date.
 * :return: 0 for Sunday to 6 for Saturday.
 */
export function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/**
 * The weekday's English name.
 *
 * :param date: A YYYY-MM-DD date.
 * :return: Such as "Saturday".
 */
export function weekdayName(date) {
  return WEEKDAYS[weekdayOf(date)];
}

/**
 * Round rupiah to the nearest 50, as cash is paid.
 *
 * :param amount: An amount in rupiah.
 * :return: The rounded amount.
 */
export function roundRupiah(amount) {
  return Math.round(amount / 50) * 50;
}

/**
 * Format rupiah for people, such as "Rp 12.500".
 *
 * :param amount: Whole rupiah.
 * :return: The text.
 */
export function rupiah(amount) {
  return `Rp ${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/**
 * A small seeded number, so the other members' bookings on a date are the same for
 * every visitor and every reload.
 *
 * :param text: The seed.
 * :return: A whole number from 0 to 2^32 - 1.
 */
function seeded(text) {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * The bank's rules over its data, with the drop-offs booked so far.
 */
export class BankRules {
  /**
   * :param bank: The bank's data from js/bank-data.js.
   * :param now: A function that gives the current moment, for tests.
   */
  constructor(bank, now = () => new Date()) {
    this.bank = bank;
    this.now = now;
    this.bookings = [];
    this.counter = 0;
  }

  /**
   * Today in the bank's time zone.
   *
   * :return: YYYY-MM-DD.
   */
  today() {
    return todayIn(this.now());
  }

  /**
   * The kinds this bank buys, with its prices and rules, in catalog order.
   *
   * :return: One row per kind.
   */
  priceList() {
    return Object.entries(this.bank.prices).map(([id, price]) => {
      const kind = kindOf(id);
      return {
        id,
        name: kind.name,
        local: kind.local,
        group: kind.group,
        pricePerKg: price.perKg,
        mixedPricePerKg: price.mixedPerKg ?? null,
        minKg: price.minKg ?? 0,
        rule: price.rule ?? "",
      };
    });
  }

  /**
   * The bank's opening window on a date, if it opens that day.
   *
   * :param date: YYYY-MM-DD.
   * :return: The window {start, end}, or undefined when closed.
   */
  windowOn(date) {
    if ((this.bank.closedDates || []).includes(date)) {
      return undefined;
    }
    return this.bank.hours.find((hours) => hours.weekday === weekdayOf(date));
  }

  /**
   * Whether a date's window has already closed: today, once the bank's clock is past its
   * closing time. A closed window is never offered or booked.
   *
   * :param date: YYYY-MM-DD.
   * :param window: The day's window {start, end}.
   * :return: True when it has closed.
   */
  windowOver(date, window) {
    return date === this.today() && timeIn(this.now()) >= window.end;
  }

  /**
   * How many drop-offs other members booked on a date before this visit. The same for
   * every visitor, so a stranger's booking does not look like a free place.
   *
   * :param date: YYYY-MM-DD.
   * :return: A count below the day's capacity.
   */
  othersOn(date) {
    const capacity = this.bank.capacityPerDay;
    return seeded(`${this.bank.id}:${date}`) % Math.max(1, capacity - 1);
  }

  /**
   * Places left for drop-offs on a date.
   *
   * :param date: YYYY-MM-DD.
   * :return: Places left, 0 when full or closed.
   */
  placesLeft(date) {
    const window = this.windowOn(date);
    if (!window || this.windowOver(date, window)) {
      return 0;
    }
    const mine = this.bookings.filter((booking) => booking.date === date).length;
    return Math.max(0, this.bank.capacityPerDay - this.othersOn(date) - mine);
  }

  /**
   * The open days from today up to the last bookable date.
   *
   * :return: Each open date with its weekday, hours and places left.
   */
  openDates() {
    const today = this.today();
    const dates = [];
    for (let offset = 0; offset <= this.bank.bookAheadDays; offset += 1) {
      const date = addDays(today, offset);
      const window = this.windowOn(date);
      if (window && !this.windowOver(date, window)) {
        dates.push({
          date,
          weekday: weekdayName(date),
          opens: window.start,
          closes: window.end,
          placesLeft: this.placesLeft(date),
        });
      }
    }
    return dates;
  }

  /**
   * Price a bag of recyclables with this bank's own prices and rules. Changes nothing.
   *
   * :param items: A list of {id, kg, condition}.
   * :return: {ok: true, lines, skipped, total, totalKg} or {ok: false, reason, field}.
   */
  quote(items) {
    if (!Array.isArray(items) || items.length === 0) {
      return { ok: false, reason: "Add at least one item with its weight in kilograms.", field: "items" };
    }
    const seen = new Set();
    const lines = [];
    const skipped = [];
    for (const item of items) {
      const kind = kindOf(item.id);
      if (!kind) {
        return { ok: false, reason: "One of the kinds is not a recyclable this site knows. Use the ids from its price list.", field: "items" };
      }
      if (seen.has(item.id)) {
        return { ok: false, reason: `${kind.name} is listed twice. Add the weights together.`, field: "items" };
      }
      seen.add(item.id);
      const kg = Number(item.kg);
      if (!Number.isFinite(kg) || kg <= 0 || kg > MAX_KG) {
        return { ok: false, reason: `The weight of ${kind.name} must be more than 0 and at most ${MAX_KG} kg.`, field: "items" };
      }
      const condition = item.condition ?? "clean";
      if (!CONDITIONS.includes(condition)) {
        return { ok: false, reason: `Condition must be "clean" or "mixed".`, field: "items" };
      }
      const price = this.bank.prices[item.id];
      if (!price) {
        skipped.push({ id: item.id, name: kind.name, kg, reason: `${this.bank.name} does not buy ${lowerFirst(kind.name)}.` });
        continue;
      }
      if (price.minKg && kg < price.minKg) {
        skipped.push({ id: item.id, name: kind.name, kg, reason: `${this.bank.name} takes ${lowerFirst(kind.name)} from ${price.minKg} kg.` });
        continue;
      }
      const perKg = condition === "clean" ? price.perKg : price.mixedPerKg;
      if (perKg == null) {
        skipped.push({ id: item.id, name: kind.name, kg, reason: `${this.bank.name} takes ${lowerFirst(kind.name)} only clean and sorted: ${price.rule}` });
        continue;
      }
      lines.push({
        id: item.id,
        name: kind.name,
        kg,
        condition,
        pricePerKg: perKg,
        value: roundRupiah(kg * perKg),
        // What the same weight would fetch clean, so a member sees what sorting is worth.
        cleanValue: roundRupiah(kg * price.perKg),
      });
    }
    const total = lines.reduce((sum, line) => sum + line.value, 0);
    const cleanTotal = lines.reduce((sum, line) => sum + line.cleanValue, 0);
    return {
      ok: true,
      bank: this.bank.name,
      pricesUpdated: this.bank.pricesUpdated,
      lines,
      skipped,
      total,
      totalText: rupiah(total),
      extraIfClean: cleanTotal - total,
      totalKg: Math.round(lines.reduce((sum, line) => sum + line.kg, 0) * 100) / 100,
      payout: this.bank.payout,
    };
  }

  /**
   * Check a drop-off booking without making it: the date, the bag and the member's
   * details. The page's form, the assistant's confirmation and the partner window all
   * call it first.
   *
   * :param args: {date, items, name, phone}. name and phone are optional here, for a
   *   check before the member has typed them.
   * :param needsContact: True to require the name and phone.
   * :return: {ok: true, date, weekday, opens, closes, quote} or {ok: false, reason, field}.
   */
  checkBooking(args, needsContact = true) {
    const today = this.today();
    const last = addDays(today, this.bank.bookAheadDays);
    if (typeof args.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(args.date)) {
      return { ok: false, reason: "Give the date as YYYY-MM-DD.", field: "date" };
    }
    if (args.date < today) {
      return { ok: false, reason: `${args.date} has passed. Today is ${today}.`, field: "date" };
    }
    if (args.date > last) {
      return { ok: false, reason: `${this.bank.name} books drop-offs up to ${last}.`, field: "date" };
    }
    const window = this.windowOn(args.date);
    if (!window) {
      return { ok: false, reason: `${this.bank.name} is closed on ${weekdayName(args.date)} ${args.date}. ${this.hoursText()}`, field: "date" };
    }
    if (this.windowOver(args.date, window)) {
      return { ok: false, reason: `Today's drop-off window at ${this.bank.name} closed at ${window.end}. Pick another open day.`, field: "date" };
    }
    if (this.placesLeft(args.date) < 1) {
      return { ok: false, reason: `${args.date} is fully booked. Pick another open day.`, field: "date" };
    }
    const quote = this.quote(args.items);
    if (!quote.ok) {
      return quote;
    }
    if (quote.lines.length === 0) {
      return { ok: false, reason: `${this.bank.name} buys none of these items. ${quote.skipped.map((line) => line.reason).join(" ")}`, field: "items" };
    }
    if (quote.totalKg < this.bank.minBookingKg) {
      return { ok: false, reason: `A booked drop-off at ${this.bank.name} starts from ${this.bank.minBookingKg} kg in total. Smaller amounts can come without booking during opening hours.`, field: "items" };
    }
    if (needsContact) {
      const name = String(args.name ?? "").trim();
      if (name.length < 2 || name.length > 60) {
        return { ok: false, reason: "Enter the member's name, 2 to 60 characters.", field: "name" };
      }
      const phone = String(args.phone ?? "").replace(/[\s-]/g, "");
      if (!/^(\+62|62|0)8\d{7,12}$/.test(phone)) {
        return { ok: false, reason: "Enter an Indonesian mobile number, such as 0812 3456 7890.", field: "phone" };
      }
    }
    return {
      ok: true,
      date: args.date,
      weekday: weekdayName(args.date),
      opens: window.start,
      closes: window.end,
      quote,
    };
  }

  /**
   * Book a drop-off. Irreversible from the site: only the bank can cancel it.
   *
   * :param args: {date, items, name, phone}.
   * :return: The booking receipt, or {ok: false, reason, field}.
   */
  book(args) {
    const check = this.checkBooking(args, true);
    if (!check.ok) {
      return check;
    }
    this.counter += 1;
    const code = `${this.bank.codePrefix}-${(seeded(`${this.bank.id}:${args.date}:${this.counter}:${this.now().getTime()}`) % 46656).toString(36).toUpperCase().padStart(3, "0")}${this.counter}`;
    const booking = {
      code,
      date: check.date,
      weekday: check.weekday,
      opens: check.opens,
      closes: check.closes,
      items: check.quote.lines.map((line) => ({ id: line.id, name: line.name, kg: line.kg, condition: line.condition })),
      estimate: check.quote.total,
      estimateText: check.quote.totalText,
      name: String(args.name).trim(),
    };
    this.bookings.push(booking);
    return {
      ok: true,
      code,
      bank: this.bank.name,
      date: booking.date,
      weekday: booking.weekday,
      opens: booking.opens,
      closes: booking.closes,
      items: booking.items,
      estimate: booking.estimate,
      estimateText: booking.estimateText,
      note: "The estimate is not a promise: the bank weighs and checks the items at drop-off and pays by its prices on that day.",
    };
  }

  /**
   * The opening hours in one sentence.
   *
   * :return: Such as "Open Wednesday 15:30–17:00 and Saturday 08:00–11:00."
   */
  hoursText() {
    return `Open ${this.daysText()}.`;
  }

  /**
   * The open days and hours, for a label that already says "Open".
   *
   * :return: Such as "Wednesday 15:30–17:00 and Saturday 08:00–11:00".
   */
  daysText() {
    return [...this.bank.hours]
      .sort((first, second) => first.weekday - second.weekday)
      .map((hours) => `${WEEKDAYS[hours.weekday]} ${hours.start}–${hours.end}`)
      .join(" and ");
  }
}
