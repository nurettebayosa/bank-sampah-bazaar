// The resident's page: the bag, the waste banks of the neighbourhood, the comparison the
// assistant made, and the drop-offs booked. The page's own controls and the assistant's
// actions both call the methods of SetorPage.
import { BagStore, todayIn } from "./bag.js";
import { CATALOG, kindOf } from "./catalog.js";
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

export class SetorPage {
  /**
   * :param doc: The document, or null in tests.
   * :param store: The bag store.
   */
  constructor(doc, store) {
    this.doc = doc;
    this.store = store;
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
      comparison: this.store.comparison,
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
   * Show a comparison of the waste banks for the bag, as their assistants reported it.
   *
   * :param rows: A list of {bank, total, notTaken, nextOpen}.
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
        return { ok: false, reason: `"${row.bank}" is not one of the waste banks on this page.` };
      }
      if (seen.has(row.bank)) {
        return { ok: false, reason: `${bank.name} is listed twice.` };
      }
      seen.add(row.bank);
      if (!Number.isInteger(row.total) || row.total < 0 || row.total > 100000000) {
        return { ok: false, reason: `Give ${bank.name}'s total as whole rupiah.` };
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
        nextOpen: String(row.nextOpen ?? "").slice(0, 60),
      });
    }
    clean.sort((first, second) => second.total - first.total || first.distanceKm - second.distanceKm);
    this.store.comparison = { bagVersion: this.store.version, rows: clean, at: new Date().toISOString() };
    this.renderComparison();
    return { ok: true, comparison: this.store.comparison };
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
    this.renderBagForm();
    this.renderBag();
    this.renderBanks();
    this.renderComparison();
    this.renderDropoffs();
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
    const comparison = this.store.comparison;
    box.hidden = !comparison;
    if (!comparison) {
      return;
    }
    const list = box.querySelector("#comparison-list");
    list.replaceChildren();
    comparison.rows.forEach((row, index) => {
      const slip = this.el("li", "", index === 0 ? "slip best" : "slip");
      const who = this.el("div", "", "slip-who");
      const link = this.el("a", row.name, "slip-name");
      link.href = row.page;
      who.append(link, this.el("span", row.nextOpen ? `${row.distanceKm} km · next open ${row.nextOpen}` : `${row.distanceKm} km · open days on its page`, "slip-meta"));
      if (row.notTaken) {
        who.append(this.el("span", `Won't take: ${row.notTaken}`, "slip-warn"));
      }
      const sum = this.el("div", "", "slip-sum");
      sum.append(this.el("span", row.totalText, "slip-total"));
      if (index === 0 && comparison.rows.length > 1) {
        sum.append(this.el("span", "Pays most", "badge"));
      }
      slip.append(who, sum);
      list.append(slip);
    });
    const spread = comparison.rows.length > 1 ? comparison.rows[0].total - comparison.rows[comparison.rows.length - 1].total : 0;
    this.text("#comparison-note", spread > 0
      ? `The same bag is worth ${rupiah(spread)} more at ${comparison.rows[0].name} than at ${comparison.rows[comparison.rows.length - 1].name}. Figures as each waste bank's own assistant gave them.`
      : "Figures as each waste bank's own assistant gave them.");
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
