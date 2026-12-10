// The arbiter: plain code, not the AI, decides which waste bank's offer meets the
// resident's terms. The terms (a minimum total, a latest day, how far they will go) stay
// in this page: the waste banks never see them, so no bank can pitch its offer to the
// resident's floor. The assistant only relays the banks' figures and the verdict.

const MAX_DAYS_AHEAD = 30;
const DISTANCES = [0.5, 1, 1.5, 2, 3, 5];

/**
 * Add days to a YYYY-MM-DD date.
 *
 * :param date: The date.
 * :param days: Days to add.
 * :return: The new date.
 */
function addDays(date, days) {
  const moment = new Date(`${date}T00:00:00Z`);
  moment.setUTCDate(moment.getUTCDate() + days);
  return moment.toISOString().slice(0, 10);
}

/**
 * A date as "Sun 13 Dec".
 *
 * :param date: YYYY-MM-DD.
 * :return: The text.
 */
export function shortDate(date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T00:00:00Z`));
}

/**
 * Format rupiah, such as "Rp 12.500".
 *
 * :param amount: Whole rupiah.
 * :return: The text.
 */
function rupiah(amount) {
  return `Rp ${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export class Arbiter {
  /** The distances the page offers, in km. */
  static DISTANCES = DISTANCES;

  /**
   * Check terms without keeping them. Every term is optional; null means "any".
   *
   * :param terms: {minTotal, latestDate, maxKm}.
   * :param today: Today, YYYY-MM-DD.
   * :return: {ok: true, terms} with clean values, or {ok: false, reason}.
   */
  static check(terms, today) {
    if (!terms || typeof terms !== "object" || Array.isArray(terms)) {
      return { ok: false, reason: "Terms must be an object." };
    }
    const clean = { minTotal: null, latestDate: null, maxKm: null };
    if (terms.minTotal !== undefined && terms.minTotal !== null) {
      const minTotal = Number(terms.minTotal);
      if (!Number.isInteger(minTotal) || minTotal < 0 || minTotal > 100000000) {
        return { ok: false, reason: "The minimum total must be whole rupiah, from 0." };
      }
      clean.minTotal = minTotal || null;
    }
    if (terms.latestDate !== undefined && terms.latestDate !== null && terms.latestDate !== "") {
      const date = String(terms.latestDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
        return { ok: false, reason: "The latest day must be a date, YYYY-MM-DD." };
      }
      if (date < today) {
        return { ok: false, reason: `The latest day ${date} has passed. Today is ${today}.` };
      }
      if (date > addDays(today, MAX_DAYS_AHEAD)) {
        return { ok: false, reason: `Choose a latest day within ${MAX_DAYS_AHEAD} days.` };
      }
      clean.latestDate = date;
    }
    if (terms.maxKm !== undefined && terms.maxKm !== null) {
      const maxKm = Number(terms.maxKm);
      if (!Number.isFinite(maxKm) || maxKm <= 0 || maxKm > 50) {
        return { ok: false, reason: "The distance must be more than 0 and at most 50 km." };
      }
      clean.maxKm = Math.round(maxKm * 10) / 10;
    }
    return { ok: true, terms: clean };
  }

  /**
   * Whether any term is set.
   *
   * :param terms: Clean terms.
   * :return: True when at least one term limits the choice.
   */
  static isSet(terms) {
    return Boolean(terms && (terms.minTotal || terms.latestDate || terms.maxKm));
  }

  /**
   * The terms in words, such as "at least Rp 25.000, by Sun 13 Dec, within 1.5 km".
   *
   * :param terms: Clean terms.
   * :return: The text, or "" when none is set.
   */
  static describe(terms) {
    if (!Arbiter.isSet(terms)) {
      return "";
    }
    return [
      terms.minTotal ? `at least ${rupiah(terms.minTotal)}` : "",
      terms.latestDate ? `by ${shortDate(terms.latestDate)}` : "",
      terms.maxKm ? `within ${terms.maxKm} km` : "",
    ].filter(Boolean).join(", ");
  }

  /**
   * Judge each bank's offer against the terms and rank them: offers that meet every
   * term first, by total then distance, then the rest the same way.
   *
   * :param rows: Offers, each {bank, name, total, distanceKm, nextOpenDate}.
   * :param terms: Clean terms.
   * :return: {rows, best, verdict}: each row gains meets and misses; best is the bank
   *   id of the winning offer or null; verdict says it in one sentence.
   */
  static judge(rows, terms) {
    const judged = rows.map((row) => {
      const misses = [];
      if (terms?.minTotal && row.total < terms.minTotal) {
        misses.push(`pays ${rupiah(row.total)}, under your ${rupiah(terms.minTotal)}`);
      }
      if (terms?.latestDate) {
        if (!row.nextOpenDate) {
          misses.push("gave no open day");
        } else if (row.nextOpenDate > terms.latestDate) {
          misses.push(`next open ${shortDate(row.nextOpenDate)}, after your ${shortDate(terms.latestDate)}`);
        }
      }
      if (terms?.maxKm && row.distanceKm > terms.maxKm) {
        misses.push(`${row.distanceKm} km away, over your ${terms.maxKm} km`);
      }
      return { ...row, meets: misses.length === 0, misses };
    });
    const byOffer = (first, second) => second.total - first.total || first.distanceKm - second.distanceKm;
    const ranked = [...judged.filter((row) => row.meets).sort(byOffer), ...judged.filter((row) => !row.meets).sort(byOffer)];
    const best = ranked.find((row) => row.meets) || null;
    let verdict;
    if (!Arbiter.isSet(terms)) {
      verdict = best ? `${best.name} pays most: ${rupiah(best.total)}.` : "No offers yet.";
    } else if (best) {
      const top = [...judged].sort(byOffer)[0];
      verdict = top.bank === best.bank
        ? `${best.name} pays most and meets your terms: ${rupiah(best.total)}.`
        : `${best.name} is the best offer that meets your terms: ${rupiah(best.total)}. ${top.name} pays more (${rupiah(top.total)}) but ${top.misses.join(" and ")}.`;
    } else {
      verdict = "No waste bank meets all your terms. Change a term, or pick from the offers below.";
    }
    return { rows: ranked, best: best ? best.bank : null, verdict };
  }
}
