// What this waste bank shares with other agent sites, through its action bridge.
// The bridge frame has no page, so the reads use the bank's data and rules with a fresh
// set of bookings. Each read has the name of the page's own action (site-actions.js),
// so the network's instructions fit both. The drop-off booking is in dropoff-window.js.
import { BankRules } from "../js/bank-rules.js";
import { BANK } from "../js/bank-data.js";
import { BankPage } from "../js/bank-page.js";
import { bagSchema } from "../js/bag-schema.js";
import { DropoffWindow } from "./dropoff-window.js";

class BridgeActions {
  /**
   * The reads return only what the public page shows: prices, open days and the bank's
   * own rules. Any agent site may use them, so a resident can price a bag here from
   * wherever they start. The booking keeps its exact list in dropoff-window.js.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads and the booking.
   *
   * :param actions: The bridge's registry facade.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.stateAction());
    actions.register(BridgeActions.quoteAction());
    actions.register(DropoffWindow.definition());
  }

  static stateAction() {
    return {
      name: "get_bank_state",
      description: "Read this waste bank: today's date, opening hours, the open days with places left, the price per kg of each kind it buys (clean and mixed), minimum weights, what it does not buy, how it pays, its page link and the price sources. Changes nothing. Call it before answering about prices or days.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.readState,
    };
  }

  static readState() {
    return Object.assign(BankPage.publicState(new BankRules(BANK)), {
      page: new URL("../index.html", import.meta.url).href,
    });
  }

  static quoteAction() {
    return {
      name: "quote_bag",
      description: "Price a bag with this waste bank's own prices and rules. Returns each line's value, the items it will not take and why, the total, how much more the bag would pay clean and sorted, the next open days with places and the page link. Books nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: { items: bagSchema(BankPage.allIds()) },
      },
      execute: (args) => {
        const rules = new BankRules(BANK);
        return BankPage.withDays(rules, rules.quote(args.items));
      },
    };
  }
}

export const registerActions = BridgeActions.registerActions;
