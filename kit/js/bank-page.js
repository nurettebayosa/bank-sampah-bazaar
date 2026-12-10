// The waste bank's page: the price board, the bag calculator, the open days and the
// drop-off booking form. The page's own forms and the assistant's actions both call the
// methods of BankPage, which keep the rules in BankRules.
import { lowerFirst } from "./catalog.js";
import { BANK, LINKS } from "./bank-data.js";
import { BankRules, rupiah, todayIn } from "./bank-rules.js";
import { CATALOG, kindOf } from "./catalog.js";

/**
 * Words that differ between a neighbourhood waste bank and the district depot.
 */
const WORDS = BANK.role === "induk"
  ? {
    who: "waste bank",
    bookTitle: "Book a delivery",
    bookLead: "For neighbourhood waste banks bringing sorted, bagged loads. Pick an open day, list the load and leave a contact.",
    bookButton: "Book this delivery",
    bagTitle: "Price a load",
    bagLead: "Enter what your waste bank is bringing. The depot buys each kind from its minimum weight.",
  }
  : {
    who: "member",
    bookTitle: "Book a drop-off",
    bookLead: "Booked drop-offs are weighed first. Pick an open day, check your bag and leave a name and number so we can reach you if the day changes.",
    bookButton: "Book this drop-off",
    bagTitle: "Price your bag",
    bagLead: "Enter roughly how much you have. Clean, sorted items pay more: the calculator shows by how much.",
  };

/**
 * The page object. It renders from the bank's data and keeps this visit's bookings.
 */
export class BankPage {
  /**
   * :param doc: The document to render into, or null in the bridge frame and in tests.
   * :param rules: The bank's rules, a fresh BankRules by default.
   */
  constructor(doc, rules = new BankRules(BANK)) {
    this.doc = doc;
    this.rules = rules;
    this.receipts = [];
    this.lastQuote = null;
  }

  /**
   * The ids this bank buys, for input schemas.
   *
   * :return: The ids, in catalog order.
   */
  static boughtIds() {
    return CATALOG.map((kind) => kind.id).filter((id) => Object.hasOwn(BANK.prices, id));
  }

  /**
   * Every catalog id, for input schemas that let the bank explain what it does not buy.
   *
   * :return: The ids, in catalog order.
   */
  static allIds() {
    return CATALOG.map((kind) => kind.id);
  }

  /**
   * The bank's public facts, the same on the page and in the bridge frame.
   *
   * :param rules: The bank's rules.
   * :return: Plain JSON data.
   */
  static publicState(rules) {
    return {
      bank: BANK.name,
      role: BANK.role === "induk" ? "District depot (bank sampah induk): buys sorted loads from neighbourhood waste banks." : "Neighbourhood waste bank (bank sampah unit): buys sorted recyclables from residents.",
      area: BANK.area,
      today: rules.today(),
      hours: rules.hoursText(),
      openDates: rules.openDates(),
      bookAheadDays: BANK.bookAheadDays,
      minBookingKg: BANK.minBookingKg,
      pricesUpdated: BANK.pricesUpdated,
      prices: rules.priceList(),
      notBought: CATALOG.filter((kind) => !Object.hasOwn(BANK.prices, kind.id)).map((kind) => kind.name),
      payout: BANK.payout,
      demo: "Demo site: the waste bank and its neighbourhood are fictional. Prices sit within published Indonesian collector prices, see sources.",
      links: BankPage.linkFacts(),
      sources: BANK.sources,
    };
  }

  /**
   * The links the page shows, such as the district depot and the residents' site.
   *
   * :return: A list of {label, url}.
   */
  static linkFacts() {
    return LINKS.map((link) => ({ label: link.label, url: link.url, about: link.about }));
  }

  /**
   * Read the whole state: public facts, the bag on the page's calculator and this
   * visit's bookings.
   *
   * :return: Plain JSON data.
   */
  getState() {
    return Object.assign(BankPage.publicState(this.rules), {
      calculator: this.lastQuote,
      bookingsThisVisit: this.receipts.map((receipt) => ({
        code: receipt.code,
        date: receipt.date,
        weekday: receipt.weekday,
        estimateText: receipt.estimateText,
      })),
    });
  }

  /**
   * Price a bag with the bank's rules and show it in the calculator. Changes no booking.
   *
   * :param items: A list of {id, kg, condition}.
   * :return: The quote, or {ok: false, reason, field}.
   */
  quoteBag(items) {
    const quote = BankPage.withDays(this.rules, this.rules.quote(items));
    if (quote.ok) {
      this.lastQuote = { items: items.map((item) => ({ id: item.id, kg: item.kg, condition: item.condition ?? "clean" })), total: quote.total, totalText: quote.totalText };
      this.showQuote(items, quote);
    }
    return quote;
  }

  /**
   * Add the next open days with places and the page link to a quote, so an assistant
   * that asks for a quote needs no second read.
   *
   * :param rules: The bank's rules.
   * :param quote: A quote from BankRules.quote.
   * :return: The quote with nextOpenDays, hours and page.
   */
  static withDays(rules, quote) {
    if (!quote.ok) {
      return quote;
    }
    return {
      ...quote,
      nextOpenDays: rules.openDates().filter((day) => day.placesLeft > 0).slice(0, 3),
      hours: rules.hoursText(),
      page: BankPage.pageUrl(),
    };
  }

  /**
   * This bank's page, from the module's own address.
   *
   * :return: The page URL.
   */
  static pageUrl() {
    return new URL("../index.html", import.meta.url).href.replace(/index\.html$/, "");
  }

  /**
   * Check a booking without making it.
   *
   * :param args: {date, items, name, phone}.
   * :return: The check, as BankRules.checkBooking gives it.
   */
  checkBooking(args) {
    return this.rules.checkBooking(args, true);
  }

  /**
   * Book a drop-off and show the receipt.
   *
   * :param args: {date, items, name, phone}.
   * :return: The receipt, or {ok: false, reason, field}.
   */
  book(args) {
    const receipt = this.rules.book(args);
    if (receipt.ok) {
      this.receipts.push(receipt);
      this.showReceipt(receipt);
      this.renderOpenDays();
    }
    return receipt;
  }

  // ----- Rendering. Nothing below runs without a document. -----

  /**
   * Render every part of the page and wire its forms.
   */
  render() {
    const doc = this.doc;
    doc.documentElement.style.setProperty("--brand", BANK.theme);
    this.text("#bank-name", BANK.name);
    this.text("#bank-area", BANK.area);
    this.text("#bank-tagline", BANK.tagline);
    this.text("#bank-hours", this.rules.hoursText());
    this.text("#bank-payout", BANK.payout);
    this.text("#prices-updated", `Prices updated ${BANK.pricesUpdated}. Today is ${this.rules.today()}.`);
    this.text("#bag-title", WORDS.bagTitle);
    this.text("#bag-lead", WORDS.bagLead);
    this.text("#book-title", WORDS.bookTitle);
    this.text("#book-lead", WORDS.bookLead);
    this.text("#book-submit", WORDS.bookButton);
    this.renderPrices();
    this.renderBagForm();
    this.renderOpenDays();
    this.renderLinks();
    this.renderSources();
    const bagForm = doc.querySelector("#bag-form");
    bagForm.addEventListener("input", () => this.onBagInput());
    bagForm.addEventListener("submit", (event) => event.preventDefault());
    doc.querySelector("#book-form").addEventListener("submit", (event) => this.onBook(event));
  }

  /**
   * Set an element's text, if the page has it.
   *
   * :param selector: A CSS selector.
   * :param value: The text.
   */
  text(selector, value) {
    const node = this.doc.querySelector(selector);
    if (node) {
      node.textContent = value;
    }
  }

  /**
   * Make an element with text and a class.
   *
   * :param tag: The tag name.
   * :param text: Its text, if any.
   * :param className: Its class, if any.
   * :return: The element.
   */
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

  /**
   * Render the price board, grouped by kind of material.
   */
  renderPrices() {
    const board = this.doc.querySelector("#price-board");
    board.replaceChildren();
    for (const row of this.rules.priceList()) {
      const item = this.el("li", "", "price-row");
      item.dataset.group = row.group.toLowerCase();
      const names = this.el("div", "", "price-names");
      names.append(this.el("span", row.name, "price-name"), this.el("span", row.local, "price-local"));
      const rule = this.el("p", row.rule + (row.minKg ? ` From ${row.minKg} kg.` : ""), "price-rule");
      names.append(rule);
      const figures = this.el("div", "", "price-figures");
      figures.append(this.el("span", rupiah(row.pricePerKg), "price-clean"), this.el("span", "per kg, clean", "price-unit"));
      figures.append(this.el("span", row.mixedPricePerKg == null ? "Clean only" : `${rupiah(row.mixedPricePerKg)} if mixed`, "price-mixed"));
      item.append(names, figures);
      board.append(item);
    }
    const missing = CATALOG.filter((kind) => !Object.hasOwn(BANK.prices, kind.id)).map((kind) => lowerFirst(kind.name));
    this.text("#not-bought", missing.length ? `Not bought here: ${missing.join(", ")}.` : "");
  }

  /**
   * Render one weight and condition row per kind the bank buys.
   */
  renderBagForm() {
    const rows = this.doc.querySelector("#bag-rows");
    rows.replaceChildren();
    for (const id of BankPage.boughtIds()) {
      const kind = kindOf(id);
      const row = this.el("div", "", "bag-row");
      const label = this.el("label", kind.name);
      label.htmlFor = `kg-${id}`;
      const kg = this.el("input");
      Object.assign(kg, { id: `kg-${id}`, name: `kg-${id}`, type: "number", min: "0", max: "500", step: "0.1", inputMode: "decimal", placeholder: "0" });
      kg.dataset.id = id;
      kg.setAttribute("aria-describedby", `unit-${id}`);
      const unit = this.el("span", "kg", "bag-unit");
      unit.id = `unit-${id}`;
      const condition = this.el("select");
      Object.assign(condition, { id: `cond-${id}`, name: `cond-${id}` });
      condition.setAttribute("aria-label", `${kind.name} condition`);
      for (const [value, text] of [["clean", "Clean, sorted"], ["mixed", "Mixed or dirty"]]) {
        const option = this.el("option", text);
        option.value = value;
        condition.append(option);
      }
      row.append(label, kg, unit, condition);
      rows.append(row);
    }
  }

  /**
   * Read the bag from the calculator.
   *
   * :return: A list of {id, kg, condition} with a weight above 0.
   */
  bagFromForm() {
    const items = [];
    for (const input of this.doc.querySelectorAll("#bag-rows input[data-id]")) {
      const kg = Number(input.value);
      if (kg > 0) {
        items.push({ id: input.dataset.id, kg, condition: this.doc.querySelector(`#cond-${input.dataset.id}`).value });
      }
    }
    return items;
  }

  /**
   * Re-price the bag as the visitor types.
   */
  onBagInput() {
    const items = this.bagFromForm();
    if (items.length === 0) {
      this.lastQuote = null;
      this.text("#bag-total", rupiah(0));
      this.text("#bag-note", "Enter a weight to see what your bag is worth here.");
      return;
    }
    const quote = this.rules.quote(items);
    if (!quote.ok) {
      this.text("#bag-note", quote.reason);
      return;
    }
    this.lastQuote = { items, total: quote.total, totalText: quote.totalText };
    this.showQuote(items, quote, false);
  }

  /**
   * Show a quote in the calculator, and fill its fields when it came from the assistant.
   *
   * :param items: The bag.
   * :param quote: The quote.
   * :param fill: True to put the bag into the fields.
   */
  showQuote(items, quote, fill = true) {
    if (!this.doc) {
      return;
    }
    if (fill) {
      for (const input of this.doc.querySelectorAll("#bag-rows input[data-id]")) {
        const item = items.find((entry) => entry.id === input.dataset.id);
        input.value = item ? String(item.kg) : "";
        this.doc.querySelector(`#cond-${input.dataset.id}`).value = item?.condition ?? "clean";
      }
    }
    this.text("#bag-total", quote.totalText);
    const notes = [];
    if (quote.extraIfClean > 0) {
      notes.push(`Clean and sorted, the same bag would pay ${rupiah(quote.extraIfClean)} more.`);
    }
    for (const skip of quote.skipped) {
      notes.push(skip.reason);
    }
    this.text("#bag-note", notes.join(" ") || `${quote.totalKg} kg, ${quote.payout}`);
  }

  /**
   * Render the open days with places left, and fill the booking form's date list.
   */
  renderOpenDays() {
    if (!this.doc) {
      return;
    }
    const list = this.doc.querySelector("#open-days");
    const select = this.doc.querySelector("#book-date");
    const chosen = select.value;
    list.replaceChildren();
    select.replaceChildren();
    for (const day of this.rules.openDates()) {
      const item = this.el("li", "", day.placesLeft ? "day" : "day day-full");
      item.append(this.el("span", `${day.weekday.slice(0, 3)} ${day.date.slice(8)}/${day.date.slice(5, 7)}`, "day-date"));
      item.append(this.el("span", `${day.opens}–${day.closes}`, "day-hours"));
      item.append(this.el("span", day.placesLeft ? `${day.placesLeft} places` : "Full", "day-left"));
      list.append(item);
      if (day.placesLeft) {
        const option = this.el("option", `${day.weekday} ${day.date}, ${day.opens}–${day.closes} (${day.placesLeft} places left)`);
        option.value = day.date;
        select.append(option);
      }
    }
    if (chosen) {
      select.value = chosen;
    }
  }

  /**
   * Book from the page's own form.
   *
   * :param event: The submit event.
   */
  onBook(event) {
    event.preventDefault();
    const form = event.target;
    const args = {
      date: form.elements["book-date"].value,
      items: this.bagFromForm(),
      name: form.elements["book-name"].value,
      phone: form.elements["book-phone"].value,
    };
    const result = this.book(args);
    const error = this.doc.querySelector("#book-error");
    if (!result.ok) {
      error.textContent = result.reason;
      error.hidden = false;
      const field = { date: "book-date", name: "book-name", phone: "book-phone", items: "kg-" + BankPage.boughtIds()[0] }[result.field];
      this.doc.querySelector(`#${field}`)?.focus();
      return;
    }
    error.hidden = true;
    form.reset();
  }

  /**
   * Show a booking receipt on the page.
   *
   * :param receipt: The receipt from book().
   */
  showReceipt(receipt) {
    if (!this.doc) {
      return;
    }
    const box = this.doc.querySelector("#receipts");
    box.hidden = false;
    const card = this.el("article", "", "receipt");
    card.append(this.el("p", receipt.code, "receipt-code"));
    card.append(this.el("p", `${receipt.weekday} ${receipt.date}, ${receipt.opens}–${receipt.closes}`, "receipt-when"));
    card.append(this.el("p", receipt.items.map((item) => `${item.kg} kg ${lowerFirst(item.name)}`).join(", ")));
    card.append(this.el("p", `Estimate ${receipt.estimateText}. ${receipt.note}`, "receipt-note"));
    box.querySelector(".receipt-list").prepend(card);
  }

  /**
   * Render the links to partner sites.
   */
  renderLinks() {
    const list = this.doc.querySelector("#partner-links");
    list.replaceChildren();
    for (const link of LINKS) {
      const item = this.el("li");
      const anchor = this.el("a", link.label);
      anchor.href = link.url;
      anchor.dataset.partner = link.id;
      item.append(anchor, this.el("span", ` ${link.about}`));
      list.append(item);
    }
  }

  /**
   * Render the price sources.
   */
  renderSources() {
    const list = this.doc.querySelector("#sources");
    list.replaceChildren();
    for (const source of BANK.sources) {
      const item = this.el("li");
      const anchor = this.el("a", source.label);
      anchor.href = source.url;
      anchor.rel = "noopener";
      item.append(anchor);
      list.append(item);
    }
  }
}

export { todayIn };
