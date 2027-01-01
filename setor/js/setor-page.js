// The resident's page: the bag, the waste banks of the neighbourhood, the comparison the
// assistant made, and the drop-offs booked. The page's own controls and the assistant's
// actions both call the methods of SetorPage.
import { Arbiter, shortDate } from "./arbiter.js";
import { BagStore, todayIn } from "./bag.js";
import { CATALOG, kindOf, lowerFirst } from "./catalog.js";
import { DIRECTORY } from "./setor-data.js";

/**
 * Format rupiah, such as "Rp 12.500".
 *
 * :param amount: Whole rupiah.
 * :return: The text.
 */
export function rupiah(amount) {
  return `Rp ${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/** The kinds on the tap-to-fill bag, with a small drawing each. The full list is in "Your bag". */
const QUICK = [
  ["pet_clear", "Bottles", "M9 2h6v3l2 3v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8l2-3ZM7 12h10M7 16h10"],
  ["aluminium_cans", "Cans", "M8 3h8l2 3v12l-2 3H8l-2-3V6ZM6 6h12M6 18h12"],
  ["cardboard", "Cardboard", "M3 8l9-4 9 4v9l-9 4-9-4ZM3 8l9 4 9-4M12 12v9"],
  ["cups_pp", "Cups", "M5 6h14l-2 15H7ZM4 6h16M13 6l2-4"],
  ["newspaper", "Newspaper", "M4 5h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2ZM17 9h3v10a2 2 0 0 1-2 2M7 9h7M7 13h7M7 17h4"],
  ["iron", "Scrap iron", "M8 3h8l5 9-5 9H8l-5-9ZM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z"],
];

export class SetorPage {
  /**
   * :param doc: The document, or null in tests.
   * :param store: The bag store.
   */
  constructor(doc, store) {
    this.doc = doc;
    this.store = store;
    // The resident's guess. It stays on the page: neither the assistant nor a bank is told.
    this.guess = null;
  }

  /**
   * How the guess did, once every waste bank has answered.
   *
   * :return: The sentence, or "" while there is no guess or not all the banks answered.
   */
  guessText() {
    const rows = this.store.comparison?.rows ?? [];
    const picked = rows.find((row) => row.bank === this.guess);
    if (!picked || rows.length < DIRECTORY.length) {
      return "";
    }
    const top = rows.reduce((best, row) => (row.total > best.total ? row : best));
    return picked.total === top.total
      ? `You guessed it: nobody pays more than ${picked.name}.`
      : `You guessed ${picked.name}. ${top.name} pays ${rupiah(top.total - picked.total)} more for the same bag.`;
  }

  /**
   * The request the "Ask all three banks" button sends for the bag on the page.
   *
   * :return: Plain words, such as "I have 3 kg of clear PET bottles. Where ...?".
   */
  askText() {
    const parts = this.store.describe().map((item) => `${item.kg} kg of ${item.condition === "mixed" ? "mixed or dirty " : ""}${lowerFirst(item.name)}`);
    const last = parts.pop();
    return `I have ${parts.length ? `${parts.join(", ")} and ` : ""}${last}. Ask all three waste banks: where does it pay most?`;
  }

  /**
   * The waste bank ids, for input schemas.
   *
   * :return: The ids.
   */
  static bankIds() {
    return DIRECTORY.map((bank) => bank.id);
  }

  /**
   * Read the page: today, the bag, the waste banks with their links and partner tools,
   * the comparison on show and the saved drop-offs.
   *
   * :return: Plain JSON data.
   */
  getState() {
    return {
      today: todayIn(),
      bag: this.store.describe(),
      bagVersion: this.store.version,
      bagTotalKg: Math.round(this.store.items.reduce((sum, item) => sum + item.kg, 0) * 10) / 10,
      wasteBanks: DIRECTORY.map((bank) => ({
        id: bank.id,
        name: bank.name,
        area: bank.area,
        distanceKm: bank.distanceKm,
        page: bank.page,
        partnerTool: bank.tool,
      })),
      terms: this.store.terms,
      termsText: Arbiter.describe(this.store.terms) || "none: every offer counts",
      comparison: this.judged(),
      dropoffs: this.store.dropoffs,
      demo: "Demo: Kampung Lumbung and its waste banks are fictional.",
    };
  }

  /**
   * Replace the bag.
   *
   * :param items: A list of {id, kg, condition}.
   * :return: The store's result.
   */
  setBag(items) {
    const result = this.store.setBag(items);
    if (result.ok) {
      this.store.comparison = null;
      this.renderBag();
      this.renderComparison();
    }
    return result;
  }

  /**
   * Replace the resident's terms and judge the offers on show again. No waste bank is
   * asked anything: the terms never leave this page.
   *
   * :param terms: {minTotal, latestDate, maxKm}; null or missing means any.
   * :return: {ok: true, terms, termsText, comparison} or {ok: false, reason}.
   */
  setTerms(terms) {
    const result = this.store.setTerms(terms, todayIn());
    if (!result.ok) {
      return result;
    }
    this.renderTerms();
    this.renderComparison();
    return { ok: true, terms: result.terms, termsText: Arbiter.describe(result.terms) || "none", comparison: this.judged() };
  }

  /**
   * The comparison on show, judged against the resident's terms by the arbiter.
   *
   * :return: {bagVersion, at, terms, rows, best, verdict}, or null when none is on show.
   */
  judged() {
    const comparison = this.store.comparison;
    if (!comparison) {
      return null;
    }
    return { bagVersion: comparison.bagVersion, at: comparison.at, terms: Arbiter.describe(this.store.terms), ...Arbiter.judge(comparison.rows, this.store.terms) };
  }

  /**
   * Show a comparison of the waste banks for the bag, as their assistants reported it.
   *
   * :param rows: A list of {bank, total, notTaken, nextOpenDate, opens, closes}.
   * :return: {ok: true, comparison} or {ok: false, reason}.
   */
  showComparison(rows) {
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, reason: "Give at least one waste bank's figures." };
    }
    const seen = new Set();
    const clean = [];
    for (const row of rows) {
      const bank = DIRECTORY.find((entry) => entry.id === row.bank);
      if (!bank) {
        // Name the banks that exist instead of echoing the value back: a bank's reply must not
        // put its own words into what the assistant reads next.
        return { ok: false, reason: `Use one of the waste banks on this page: ${DIRECTORY.map((entry) => entry.id).join(", ")}.` };
      }
      if (seen.has(row.bank)) {
        return { ok: false, reason: `${bank.name} is listed twice.` };
      }
      seen.add(row.bank);
      if (!Number.isInteger(row.total) || row.total < 0 || row.total > 100000000) {
        return { ok: false, reason: `Give ${bank.name}'s total as whole rupiah.` };
      }
      const nextOpenDate = row.nextOpenDate ? String(row.nextOpenDate) : "";
      if (nextOpenDate && !/^\d{4}-\d{2}-\d{2}$/.test(nextOpenDate)) {
        return { ok: false, reason: `Give ${bank.name}'s next open day as YYYY-MM-DD, or leave it out.` };
      }
      const hours = [row.opens, row.closes].map((time) => (time ? String(time) : ""));
      if (hours.some((time) => time && !/^\d{2}:\d{2}$/.test(time))) {
        return { ok: false, reason: `Give ${bank.name}'s opening hours as HH:MM, as it gave them.` };
      }
      clean.push({
        bank: row.bank,
        name: bank.name,
        distanceKm: bank.distanceKm,
        page: bank.page,
        total: row.total,
        totalText: rupiah(row.total),
        // Only kinds that are in the bag: a bank's general "we don't buy glass" is not
        // about this bag.
        notTaken: (Array.isArray(row.notTaken) ? row.notTaken : [])
          .filter((id) => this.store.items.some((item) => item.id === id))
          .map((id) => kindOf(id).name)
          .join(", "),
        // Written here from the bank's own fields, not composed by the assistant.
        nextOpen: nextOpenDate ? `${shortDate(nextOpenDate)}${hours[0] && hours[1] ? ` ${hours[0]}–${hours[1]}` : ""}` : "",
        nextOpenDate,
      });
    }
    this.store.comparison = { bagVersion: this.store.version, rows: clean, at: new Date().toISOString() };
    this.renderComparison();
    return { ok: true, comparison: this.judged() };
  }

  /**
   * Save a drop-off a waste bank booked.
   *
   * :param dropoff: The booking's code and details from the bank.
   * :return: The store's result.
   */
  saveDropoff(dropoff) {
    const bank = DIRECTORY.find((entry) => entry.id === dropoff.bank);
    const result = this.store.saveDropoff({ ...dropoff, bank: bank ? bank.name : dropoff.bank, page: bank ? bank.page : "" });
    if (result.ok) {
      this.renderDropoffs();
    }
    return result;
  }

  /**
   * Forget a saved drop-off.
   *
   * :param code: The booking code.
   * :return: The store's result.
   */
  forgetDropoff(code) {
    const result = this.store.forgetDropoff(code);
    if (result.ok) {
      this.renderDropoffs();
    }
    return result;
  }

  // ----- Rendering. Nothing below runs without a document. -----

  render() {
    this.renderPlay();
    this.renderBagForm();
    this.renderBag();
    this.renderBanks();
    this.renderTermsForm();
    this.renderTerms();
    this.renderComparison();
    this.renderDropoffs();
    this.doc.querySelector("#terms-form").addEventListener("submit", (event) => this.onSaveTerms(event));
    this.doc.querySelector("#terms-clear").addEventListener("click", () => {
      this.setTerms({});
      this.text("#terms-status", "Terms cleared: every offer counts.");
    });
    const form = this.doc.querySelector("#bag-form");
    form.addEventListener("submit", (event) => this.onSaveBag(event));
    this.doc.querySelector("#bag-clear").addEventListener("click", () => {
      this.setBag([]);
      this.text("#bag-status", "Bag emptied.");
    });
  }

  text(selector, value) {
    const node = this.doc?.querySelector(selector);
    if (node) {
      node.textContent = value;
    }
  }

  el(tag, text = "", className = "") {
    const node = this.doc.createElement(tag);
    if (text) {
      node.textContent = text;
    }
    if (className) {
      node.className = className;
    }
    return node;
  }

  renderPlay() {
    const kinds = this.doc.querySelector("#play-kinds");
    for (const [id, name, path] of QUICK) {
      const button = this.el("button", "", "kind");
      button.type = "button";
      button.dataset.id = id;
      const svg = this.doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const line = this.doc.createElementNS("http://www.w3.org/2000/svg", "path");
      line.setAttribute("d", path);
      svg.append(line);
      button.append(svg, this.el("span", name, "kind-name"), this.el("span", "", "kind-kg"));
      button.addEventListener("click", () => this.onTap(id, svg));
      kinds.append(button);
    }
    const banks = this.doc.querySelector("#play-banks");
    for (const bank of DIRECTORY) {
      const label = this.el("label", "", "guess");
      label.style.setProperty("--bank", bank.theme);
      const radio = this.el("input");
      Object.assign(radio, { type: "radio", name: "guess", value: bank.id });
      radio.addEventListener("change", () => {
        this.guess = bank.id;
        this.renderComparison();
      });
      label.append(radio, this.el("span", bank.name.replace("Bank Sampah ", ""), "guess-name"), this.el("span", `${bank.distanceKm} km`, "guess-km"));
      banks.append(label);
    }
    this.doc.querySelector("#play-ask").addEventListener("click", () => this.onAsk());
    this.doc.querySelector("#play-empty").addEventListener("click", () => {
      this.setBag([]);
      this.text("#play-status", "Bag emptied.");
    });
  }

  /** Add one kilogram of a kind, and drop its drawing into the sack. */
  onTap(id, drawing) {
    const items = this.store.items.map((item) => ({ ...item }));
    const item = items.find((entry) => entry.id === id);
    if (item) {
      item.kg += 1;
    } else {
      items.push({ id, kg: 1, condition: "clean" });
    }
    const result = this.setBag(items);
    this.text("#play-status", result.ok ? "" : result.reason);
    const sack = this.doc.querySelector("#sack");
    if (!result.ok || !sack.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const from = drawing.getBoundingClientRect();
    const to = sack.getBoundingClientRect();
    const copy = drawing.cloneNode(true);
    copy.classList.add("falling");
    Object.assign(copy.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    this.doc.body.append(copy);
    const x = to.left + to.width / 2 - from.left - from.width / 2;
    const y = to.top + to.height * 0.16 - from.top;
    copy.animate([
      { transform: "none", opacity: 1 },
      { transform: `translate(${x * 0.55}px, ${y - 40}px) rotate(25deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${x}px, ${y}px) rotate(70deg) scale(0.6)`, opacity: 0 },
    ], { duration: 380, easing: "ease-in" }).finished.finally(() => copy.remove());
    sack.animate([{ transform: "none" }, { transform: "scale(1.07, 0.93)" }, { transform: "none" }], { duration: 220, delay: 320, easing: "ease-out" });
  }

  /** Put the request in the chat and send it, as if the resident had typed it. */
  onAsk() {
    if (!this.store.items.length) {
      this.text("#play-status", "Tap something into the bag first.");
      this.doc.querySelector("#play-kinds button").focus();
      return;
    }
    const input = this.doc.querySelector("#ns-input");
    const send = this.doc.querySelector("#ns-send");
    if (!input || !send || send.disabled) {
      this.text("#play-status", "The assistant is still loading or busy. Try again in a moment.");
      return;
    }
    input.value = this.askText();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
    this.text("#play-status", "Asked. Allow each bank's card in the chat to get its price.");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.doc.querySelector("#assistant").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }

  renderBagForm() {
    const rows = this.doc.querySelector("#bag-rows");
    rows.replaceChildren();
    for (const kind of CATALOG) {
      const row = this.el("div", "", "bag-row");
      const label = this.el("label", "", "bag-label");
      label.htmlFor = `kg-${kind.id}`;
      label.append(this.el("span", kind.name, "bag-name"), this.el("span", kind.local, "bag-local"));
      label.title = kind.hint;
      const kg = this.el("input");
      Object.assign(kg, { id: `kg-${kind.id}`, name: `kg-${kind.id}`, type: "number", min: "0", max: "500", step: "0.1", inputMode: "decimal", placeholder: "0" });
      kg.dataset.id = kind.id;
      kg.setAttribute("aria-label", `${kind.name}, kilograms`);
      const condition = this.el("select");
      Object.assign(condition, { id: `cond-${kind.id}`, name: `cond-${kind.id}` });
      condition.setAttribute("aria-label", `${kind.name} condition`);
      for (const [value, text] of [["clean", "Clean, sorted"], ["mixed", "Mixed or dirty"]]) {
        const option = this.el("option", text);
        option.value = value;
        condition.append(option);
      }
      row.append(label, kg, this.el("span", "kg", "bag-unit"), condition);
      rows.append(row);
    }
  }

  renderBag() {
    if (!this.doc) {
      return;
    }
    for (const input of this.doc.querySelectorAll("#bag-rows input[data-id]")) {
      const item = this.store.items.find((entry) => entry.id === input.dataset.id);
      input.value = item ? String(item.kg) : "";
      this.doc.querySelector(`#cond-${input.dataset.id}`).value = item?.condition ?? "clean";
      input.closest(".bag-row").classList.toggle("has-weight", Boolean(item));
    }
    const total = this.store.items.reduce((sum, item) => sum + item.kg, 0);
    for (const button of this.doc.querySelectorAll("#play-kinds .kind")) {
      const item = this.store.items.find((entry) => entry.id === button.dataset.id);
      button.classList.toggle("in-bag", Boolean(item));
      button.querySelector(".kind-kg").textContent = item ? `${item.kg} kg` : "+1 kg";
    }
    this.text("#sack-kg", `${Math.round(total * 10) / 10} kg`);
    this.doc.querySelector("#sack").style.setProperty("--full", String(Math.min(total / 8, 1)));
    this.text("#bag-summary", this.store.items.length
      ? `${Math.round(total * 10) / 10} kg in ${this.store.items.length} kind${this.store.items.length > 1 ? "s" : ""}`
      : "Your bag is empty");
  }

  onSaveBag(event) {
    event.preventDefault();
    const items = [];
    for (const input of this.doc.querySelectorAll("#bag-rows input[data-id]")) {
      const kg = Number(input.value);
      if (kg > 0) {
        items.push({ id: input.dataset.id, kg, condition: this.doc.querySelector(`#cond-${input.dataset.id}`).value });
      }
    }
    const result = this.setBag(items);
    this.text("#bag-status", result.ok ? "Bag saved. Ask the assistant where it pays most." : result.reason);
  }

  /** Fill the terms form's day and distance choices. */
  renderTermsForm() {
    const today = todayIn();
    const day = this.doc.querySelector("#terms-day");
    day.replaceChildren(Object.assign(this.el("option", "Any day"), { value: "" }));
    for (let offset = 0; offset < 14; offset++) {
      const moment = new Date(`${today}T00:00:00Z`);
      moment.setUTCDate(moment.getUTCDate() + offset);
      const date = moment.toISOString().slice(0, 10);
      day.append(Object.assign(this.el("option", offset === 0 ? `Today, ${shortDate(date)}` : shortDate(date)), { value: date }));
    }
    const km = this.doc.querySelector("#terms-km");
    km.replaceChildren(Object.assign(this.el("option", "Any distance"), { value: "" }));
    for (const distance of Arbiter.DISTANCES) {
      km.append(Object.assign(this.el("option", `Within ${distance} km`), { value: String(distance) }));
    }
  }

  /** Show the saved terms in the form and the summary line. */
  renderTerms() {
    if (!this.doc) {
      return;
    }
    const terms = this.store.terms;
    this.doc.querySelector("#terms-min").value = terms.minTotal ? String(terms.minTotal) : "";
    const day = this.doc.querySelector("#terms-day");
    if (terms.latestDate && ![...day.options].some((option) => option.value === terms.latestDate)) {
      day.append(Object.assign(this.el("option", shortDate(terms.latestDate)), { value: terms.latestDate }));
    }
    day.value = terms.latestDate ?? "";
    const km = this.doc.querySelector("#terms-km");
    if (terms.maxKm && ![...km.options].some((option) => option.value === String(terms.maxKm))) {
      km.append(Object.assign(this.el("option", `Within ${terms.maxKm} km`), { value: String(terms.maxKm) }));
    }
    km.value = terms.maxKm ? String(terms.maxKm) : "";
    this.text("#terms-summary", Arbiter.describe(terms) ? `Your terms: ${Arbiter.describe(terms)}.` : "No terms: every offer counts.");
  }

  onSaveTerms(event) {
    event.preventDefault();
    const min = this.doc.querySelector("#terms-min").value.trim();
    const result = this.setTerms({
      minTotal: min ? Math.round(Number(min)) : null,
      latestDate: this.doc.querySelector("#terms-day").value || null,
      maxKm: this.doc.querySelector("#terms-km").value ? Number(this.doc.querySelector("#terms-km").value) : null,
    });
    this.text("#terms-status", result.ok ? "Terms saved on this page. The waste banks never see them." : result.reason);
  }

  renderBanks() {
    const list = this.doc.querySelector("#bank-list");
    list.replaceChildren();
    for (const bank of DIRECTORY) {
      const card = this.el("li", "", "bank-card");
      card.style.setProperty("--bank", bank.theme);
      const name = this.el("a", bank.name, "bank-name");
      name.href = bank.page;
      card.append(name, this.el("span", `${bank.area} · ${bank.distanceKm} km`, "bank-area"), this.el("p", bank.tagline, "bank-tagline"));
      list.append(card);
    }
  }

  renderComparison() {
    if (!this.doc) {
      return;
    }
    const box = this.doc.querySelector("#comparison");
    const comparison = this.judged();
    box.hidden = !comparison;
    const guess = this.guessText();
    this.text("#guess-result", guess);
    this.doc.querySelector("#guess-result").hidden = !guess;
    if (!comparison) {
      return;
    }
    const withTerms = Arbiter.isSet(this.store.terms);
    const list = box.querySelector("#comparison-list");
    list.replaceChildren();
    for (const row of comparison.rows) {
      const best = row.bank === comparison.best;
      const slip = this.el("li", "", best ? "slip best" : withTerms && !row.meets ? "slip misses" : "slip");
      const who = this.el("div", "", "slip-who");
      const link = this.el("a", row.name, "slip-name");
      link.href = row.page;
      who.append(link, this.el("span", row.nextOpen ? `${row.distanceKm} km · next open ${row.nextOpen}` : `${row.distanceKm} km · open days on its page`, "slip-meta"));
      if (row.notTaken) {
        who.append(this.el("span", `Won't take: ${row.notTaken}`, "slip-warn"));
      }
      if (withTerms) {
        who.append(row.meets ? this.el("span", "Meets your terms", "slip-ok") : this.el("span", `Misses: ${row.misses.join("; ")}`, "slip-warn"));
      }
      const sum = this.el("div", "", "slip-sum");
      sum.append(this.el("span", row.totalText, "slip-total"));
      if (best && (withTerms || comparison.rows.length > 1)) {
        sum.append(this.el("span", withTerms ? "Fits your terms" : "Pays most", "badge"));
      }
      slip.append(who, sum);
      list.append(slip);
    }
    const sorted = [...comparison.rows].sort((first, second) => second.total - first.total);
    const spread = sorted.length > 1 ? sorted[0].total - sorted[sorted.length - 1].total : 0;
    const figures = "Figures as each waste bank's own assistant gave them.";
    if (withTerms) {
      this.text("#comparison-note", `${comparison.verdict} Setor's code checked every offer against your terms, which the waste banks never see. ${figures}`);
    } else {
      this.text("#comparison-note", spread > 0
        ? `The same bag is worth ${rupiah(spread)} more at ${sorted[0].name} than at ${sorted[sorted.length - 1].name}. ${figures}`
        : figures);
    }
  }

  renderDropoffs() {
    if (!this.doc) {
      return;
    }
    const list = this.doc.querySelector("#dropoff-list");
    list.replaceChildren();
    this.text("#dropoff-empty", this.store.dropoffs.length ? "" : "No drop-offs booked yet.");
    for (const dropoff of this.store.dropoffs) {
      const item = this.el("li", "", "dropoff");
      item.append(this.el("span", dropoff.code, "dropoff-code"));
      const what = this.el("span", "", "dropoff-what");
      what.append(this.el("strong", dropoff.bank), this.doc.createTextNode(` · ${dropoff.date} ${dropoff.hours} · est. ${dropoff.estimateText}`));
      item.append(what);
      const forget = this.el("button", "Forget", "link-button");
      forget.type = "button";
      forget.setAttribute("aria-label", `Forget drop-off ${dropoff.code}. It stays booked at the waste bank.`);
      forget.addEventListener("click", () => this.forgetDropoff(dropoff.code));
      item.append(forget);
      list.append(item);
    }
  }
}
