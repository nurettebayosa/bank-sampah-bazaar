// Registers this waste bank's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method of the page object in App.page, so the assistant and the
// page's own forms follow the same rules in js/bank-rules.js.
import { App } from "./js/app.js";
import { BankPage } from "./js/bank-page.js";
import { bagSchema } from "./js/bag-schema.js";

class SiteActions {
  /**
   * Register every action.
   *
   * :param actions: The runtime registry facade.
   */
  static registerActions(actions) {
    actions.register(SiteActions.stateAction());
    actions.register(SiteActions.quoteAction());
    actions.register(SiteActions.bookAction());
  }

  static stateAction() {
    return {
      name: "get_bank_state",
      description: "Read this waste bank: today's date, opening hours, the open days with places left, the price per kg of each kind it buys (clean and mixed), minimum weights, what it does not buy, how members are paid, the bag in the page's calculator, bookings made this visit, links to partner sites and the price sources. Changes nothing. Call it before answering about prices, days or bookings.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static quoteAction() {
    return {
      name: "quote_bag",
      description: "Price a bag with this waste bank's own prices and rules, and show it in the page's calculator. Returns each line's value, the items it will not take and why, the total, how much more the bag would pay clean and sorted, and the next open days with places. Books nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        // Any catalog id: the bank explains the kinds it does not buy.
        properties: { items: bagSchema(SiteActions.allIds()) },
      },
      execute: (args) => App.page.quoteBag(args.items),
    };
  }

  static bookAction() {
    return {
      name: "book_dropoff",
      description: "Book a drop-off of the bag on an open day. First ask for the visitor's name and Indonesian mobile number, and a date from openDates in website_get_bank_state. The browser asks the visitor to confirm. Returns the booking code, the day and hours, and an estimate, or ok false with the bank's reason. A booking cannot be changed or cancelled from this site.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "items", "name", "phone"],
        properties: {
          date: { type: "string", format: "date", description: "An open date, YYYY-MM-DD, from openDates." },
          items: bagSchema(SiteActions.allIds()),
          name: { type: "string", minLength: 2, maxLength: 60, description: "The name the visitor gave." },
          phone: { type: "string", minLength: 9, maxLength: 16, description: "The Indonesian mobile number the visitor gave, such as 0812 3456 7890." },
        },
      },
      execute: (args) => App.page.book(args),
    };
  }

  /**
   * Every catalog id.
   *
   * :return: The ids.
   */
  static allIds() {
    return BankPage.allIds();
  }
}

export const registerActions = SiteActions.registerActions;
