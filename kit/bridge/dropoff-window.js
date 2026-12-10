// A write this site shares with other agent sites, such as a booking or an order.
// bridge-actions.js registers it.
//
// A partner's write runs in a window on this site that the visitor sees, not in the
// partner's page. This module shows there what will happen and a form for the visitor's
// own details, with the site's stylesheet. The calling assistant gets back only a
// reference and what was done, never what the visitor typed.
//
// It uses the bank's rules (js/bank-rules.js), the same ones the page's own form uses.
import { lowerFirst } from "../js/catalog.js";
import { BankRules, rupiah } from "../js/bank-rules.js";
import { BANK, BOOKING_CALLERS } from "../js/bank-data.js";
import { BankPage } from "../js/bank-page.js";
import { bagSchema } from "../js/bag-schema.js";

/**
 * Shares one write, made in one call, with the rules the page's own form uses.
 *
 * The window starts a fresh store, like a fresh page, so it cannot see what the visitor
 * did on the site's page, such as a basket. A site with no server keeps the change only
 * in this window. A real site sends it to its own server in submit.
 */
export class DropoffWindow {
  /**
   * The sites allowed to make this write, as exact origins with the port. Never "*".
   * Only the residents' site may book here, never "*".
   */
  static CALLERS = BOOKING_CALLERS;

  /**
   * The visitor's own details, which the agents never see: the fields the page's
   * own form asks for, with the store's names.
   */
  static FIELDS = [
    {
      name: "name",
      label: "Name",
      type: "text",
      autocomplete: "name",
      maxLength: 60,
    },
    {
      name: "phone",
      label: "Mobile number",
      type: "tel",
      autocomplete: "tel",
      maxLength: 16,
    },
  ];

  /**
   * The bank's name, for the window's header and title.
   */
  static SITE_NAME = BANK.name;

  /**
   * The confirm button's label, which says what it does.
   */
  static CONFIRM_LABEL = BANK.role === "induk" ? "Book this delivery" : "Book this drop-off";

  /**
   * Describe the shared write.
   *
   * :return: The action definition.
   */
  static definition() {
    return {
      // A name the page has no action for: the page books with book_dropoff.
      name: "request_dropoff",
      // Say that a window opens and that the visitor types their own details, so the agent
      // never asks for them, and what comes back.
      description: "Book a drop-off of the bag at this waste bank on an open date from get_bank_state. A window opens on this site, where the visitor checks the day and the estimate and types their own name and mobile number, so never ask for them. It returns only once the visitor has confirmed or cancelled there. Returns the booking code, the day, the hours and the estimate, or ok false with the bank's reason, such as a closed day or the visitor cancelling.",
      // "irreversible" for a change the visitor cannot undo, such as a booking or an order,
      // or "write" for one they can. A partner's write opens this window either way.
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: DropoffWindow.CALLERS,
      // The form below shows the change and asks the visitor to confirm or cancel, so the
      // bridge's generic dialog of the raw arguments is not needed.
      confirmsInWindow: true,
      // Only what the agent knows: the day and the bag. Never names or phone numbers.
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "items"],
        properties: {
          date: { type: "string", format: "date", description: "An open date, YYYY-MM-DD, from openDates in get_bank_state." },
          items: bagSchema(BankPage.allIds()),
        },
      },
      execute: DropoffWindow.start,
    };
  }

  /**
   * Check the request with the site's rules, then ask the visitor in this window.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the visitor's cancel.
   */
  static start(args, context) {
    const store = new BankRules(BANK);
    // A request the bank would refuse gets no form, only the bank's reason.
    const check = store.checkBooking(args, false);
    if (!check.ok) {
      return {
        ok: false,
        reason: check.reason,
      };
    }
    const state = {
      store: store,
      request: args,
      check: check,
      caller: DropoffWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(DropoffWindow.showForm.bind(null, state));
  }

  /**
   * Show what will happen and the details form, and wait for the visitor.
   *
   * :param state: The store, the request, the caller and whether the form is done.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = DropoffWindow.SITE_NAME;
    DropoffWindow.addStyles();
    const box = DropoffWindow.element("main", "");
    box.append(
      DropoffWindow.intro(state),
      DropoffWindow.summaryCard(state),
      DropoffWindow.form(state, box),
    );
    document.body.append(DropoffWindow.header(), box);
    state.form.elements[DropoffWindow.FIELDS[0].name].focus();
  }

  /**
   * Add the site's stylesheet to the page head.
   */
  static addStyles() {
    // Resolved from this module, so the bridge page's own location does not matter.
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
    // The shared bridge page has no viewport tag; without one a phone lays the window
    // out 980px wide and shrinks it.
    if (!document.querySelector('meta[name="viewport"]')) {
      const viewport = document.createElement("meta");
      viewport.name = "viewport";
      viewport.content = "width=device-width, initial-scale=1";
      document.head.append(viewport);
    }
    document.documentElement.style.setProperty("--brand", BANK.theme);
    document.body.classList.add("window-page");
  }

  /**
   * Make the site's header, with its name, so the visitor sees whose window this is.
   *
   * :return: The header element.
   */
  static header() {
    const header = document.createElement("header");
    header.append(DropoffWindow.element("span", DropoffWindow.SITE_NAME, "brand"));
    return header;
  }

  /**
   * Say which site asked for this, and where the visitor's details go.
   *
   * :param state: The window's state, with the caller's host.
   * :return: The intro section.
   */
  static intro(state) {
    const intro = DropoffWindow.element("section", "", "intro");
    intro.append(
      DropoffWindow.element("h1", DropoffWindow.CONFIRM_LABEL.replace(" this ", " a ")),
      DropoffWindow.element("p", `The assistant on ${state.caller} asked us to do this for you. Type your details here, not in the chat. When you confirm, its chat gets the reference and what was done, not your details.`),
    );
    return intro;
  }

  /**
   * Show what will happen and what it costs, with the site's own terms.
   *
   * :param state: The window's state, with the store and the request.
   * :return: The summary section.
   */
  static summaryCard(state) {
    const card = DropoffWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are confirming");
    for (const line of DropoffWindow.summaryLines(state.check)) {
      card.append(DropoffWindow.element("p", line));
    }
    return card;
  }

  /**
   * Make the details form, with the confirm button and Cancel.
   *
   * :param state: The window's state. The form and its error lines are stored on it.
   * :param box: The window's content, replaced once the visitor confirms or cancels.
   * :return: The form.
   */
  static form(state, box) {
    const form = DropoffWindow.element("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    // A problem with the request itself, found when the visitor confirms, shows first.
    state.messages.request = DropoffWindow.message("request");
    state.messages.request.setAttribute("role", "alert");
    const fieldset = document.createElement("fieldset");
    fieldset.append(DropoffWindow.element("legend", "Your details"));
    for (const field of DropoffWindow.FIELDS) {
      fieldset.append(DropoffWindow.field(state, field));
    }
    const confirmButton = DropoffWindow.element("button", DropoffWindow.CONFIRM_LABEL);
    confirmButton.type = "submit";
    const cancelButton = DropoffWindow.element("button", "Cancel", "secondary");
    cancelButton.type = "button";
    const actions = DropoffWindow.element("div", "", "actions");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", DropoffWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", DropoffWindow.cancel.bind(null, state, box));
    return form;
  }

  /**
   * Make one labelled input with its error line.
   *
   * :param state: The window's state. The field's error line is stored on it.
   * :param field: The field from FIELDS.
   * :return: The field's wrapper.
   */
  static field(state, field) {
    const id = `write-${field.name}`;
    const wrap = DropoffWindow.element("div", "", "field");
    const label = DropoffWindow.element("label", field.label);
    label.htmlFor = id;
    const input = document.createElement("input");
    input.id = id;
    input.name = field.name;
    input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.required = true;
    state.messages[field.name] = DropoffWindow.message(field.name);
    input.setAttribute("aria-describedby", state.messages[field.name].id);
    wrap.append(label, input, state.messages[field.name]);
    return wrap;
  }

  /**
   * Check the details with the site's rules, and make the change when they pass.
   *
   * :param state: The window's state, with the form, the store and the resolver.
   * :param box: The window's content, replaced once the change is made.
   * :param event: The submit event.
   */
  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const details = {};
    for (const field of DropoffWindow.FIELDS) {
      details[field.name] = state.form.elements[field.name].value;
    }
    const errors = DropoffWindow.detailErrors(state, details);
    DropoffWindow.showErrors(state, errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    // The same call the page's own form makes. A real site sends it to its server.
    const done = state.store.book({ ...state.request, ...details });
    state.done = true;
    box.replaceChildren(DropoffWindow.confirmation(state, done));
    state.resolve(DropoffWindow.result(done));
  }

  /**
   * Show each error under its field, mark the field invalid, and focus the first one.
   *
   * :param state: The window's state, with the form and its error lines.
   * :param errors: The store's errors by field name, empty when all is fine.
   */
  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) {
          first = input;
        }
      }
    }
    first?.focus();
  }

  /**
   * Show the result in this window, with what the page's own confirmation shows,
   * such as what was done and the details the visitor typed, so they can check them here.
   *
   * :param state: The window's state, with the caller's host.
   * :param done: The store's result, with its reference.
   * :return: The confirmation section.
   */
  static confirmation(state, done) {
    const box = DropoffWindow.element("section", "", "confirmation");
    box.append(
      DropoffWindow.element("h2", "Done"),
      DropoffWindow.element("p", `Your booking code is ${done.code}: ${done.weekday} ${done.date}, ${done.opens}–${done.closes}. Show it at the scale.`),
      DropoffWindow.element("p", `Estimate ${done.estimateText}. ${done.note}`),
      DropoffWindow.element("p", `This window closes now. The chat on ${state.caller} shows the reference too.`),
    );
    return box;
  }

  /**
   * End the action without a change, after the visitor clicks Cancel.
   *
   * :param state: The resolver, the caller's host and whether the form is done.
   * :param box: The window's content.
   */
  static cancel(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const notice = DropoffWindow.element("section", "", "panel");
    notice.append(
      DropoffWindow.element("h2", "Cancelled"),
      DropoffWindow.element("p", `Nothing was done. This window closes now, and the chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The visitor cancelled in this site's window. Nothing was done.",
    });
  }

  /**
   * Describe the result for the calling assistant. It leaves out what the visitor typed:
   * that stays in this site's window.
   *
   * :param done: The store's result.
   * :return: The reference and what was done.
   */
  static result(done) {
    return {
      ok: true,
      // Never the visitor's details.
      code: done.code,
      bank: done.bank,
      date: done.date,
      weekday: done.weekday,
      opens: done.opens,
      closes: done.closes,
      items: done.items,
      estimate: done.estimate,
      estimateText: done.estimateText,
      page: new URL("../index.html", import.meta.url).href,
      note: "Done. The visitor checked it and typed their details in this site's window, which has now closed.",
    };
  }

  /**
   * The lines the page's own form shows before it books: the day, the bag and the
   * estimate, with what the bank will not take.
   *
   * :param check: The bank's check of the request.
   * :return: Lines of text.
   */
  static summaryLines(check) {
    const lines = [
      `${BANK.name}, ${BANK.area}`,
      `${check.weekday} ${check.date}, ${check.opens}–${check.closes}`,
    ];
    for (const line of check.quote.lines) {
      lines.push(`${line.kg} kg ${lowerFirst(line.name)} (${line.condition}) × ${rupiah(line.pricePerKg)} = ${rupiah(line.value)}`);
    }
    for (const skip of check.quote.skipped) {
      lines.push(`Not taken: ${skip.reason}`);
    }
    lines.push(`Estimate ${check.quote.totalText}. ${BANK.payout} The bank weighs the bag at drop-off and pays by that day's prices.`);
    return lines;
  }

  /**
   * Check the visitor's details with the bank's rules.
   *
   * :param state: The window's state, with the store and the request.
   * :param details: {name, phone}.
   * :return: Errors by field name, empty when all is fine.
   */
  static detailErrors(state, details) {
    const check = state.store.checkBooking({ ...state.request, ...details }, true);
    if (check.ok) {
      return {};
    }
    const field = ["name", "phone"].includes(check.field) ? check.field : "request";
    return { [field]: check.reason };
  }

  /**
   * Give the host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin from the bridge, if any.
   * :return: The host, or "another site" when the origin is missing or not a URL.
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :param className: The class, or "" for none.
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Make a hidden error line for one field.
   *
   * :param name: The field's name, for the line's id.
   * :return: The element.
   */
  static message(name) {
    const line = DropoffWindow.element("p", "", "field-error");
    line.id = `write-${name}-error`;
    line.hidden = true;
    return line;
  }
}
