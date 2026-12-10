// Registers Setor's operations with the agent runtime. Each wraps a method of the page
// object in App.page. None is irreversible: the resident can change the bag, the
// comparison and the saved list back on the page. Bookings are made on the waste banks'
// own sites, in their windows.
import { App } from "./js/app.js";
import { catalogIds, CONDITIONS } from "./js/catalog.js";
import { SetorPage } from "./js/setor-page.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.stateAction());
    actions.register(SiteActions.setBagAction());
    actions.register(SiteActions.comparisonAction());
    actions.register(SiteActions.saveDropoffAction());
  }

  static stateAction() {
    return {
      name: "get_bag_state",
      description: "Read today's date, the resident's bag (kinds, kg, clean or mixed), the waste banks of the neighbourhood with their distance, page link and partner tool, the comparison on show and the drop-offs booked. Changes nothing. Call it first in every turn.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static setBagAction() {
    return {
      name: "set_bag",
      description: "Replace the bag on the page with what the visitor says they have. Call it when they describe their recyclables, with every kind they still have. The visitor can edit it on the page. Returns the bag.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: {
          items: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "kg", "condition"],
              properties: {
                id: { type: "string", enum: catalogIds(), description: "Kind id." },
                kg: { type: "number", minimum: 0.1, maximum: 500, description: "Weight in kg, from the visitor." },
                condition: { type: "string", enum: [...CONDITIONS], description: "clean unless the visitor says dirty or mixed." },
              },
            },
          },
        },
      },
      execute: (args) => App.page.setBag(args.items),
    };
  }

  static comparisonAction() {
    return {
      name: "show_comparison",
      description: "Show the waste banks' quotes for the bag on the page, best first. One row for every bank that gave a total in this turn, usually all three. Use only the totals and dates they gave. Returns what the page shows.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["rows"],
        properties: {
          rows: {
            type: "array",
            minItems: 1,
            maxItems: 3,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["bank", "total", "notTaken", "nextOpen"],
              properties: {
                bank: { type: "string", enum: SetorPage.bankIds(), description: "Waste bank id from website_get_bag_state." },
                total: { type: "integer", minimum: 0, maximum: 100000000, description: "The bank's total for the bag in whole rupiah, as it gave it." },
                notTaken: { type: "array", maxItems: 10, items: { type: "string", enum: catalogIds() }, description: "Ids of the kinds from this bag the bank said it will not take. Empty when it takes the whole bag." },
                nextOpen: { type: "string", maxLength: 60, description: "The first of its nextOpenDays with places, in English, such as Sat 12 Dec 08:00–11:00. Empty if it gave none." },
              },
            },
          },
        },
      },
      execute: (args) => App.page.showComparison(args.rows),
    };
  }

  static saveDropoffAction() {
    return {
      name: "save_dropoff",
      description: "Save a drop-off that a waste bank booked, with the code and details it returned, to the visitor's list on this page. Call it right after a bank returns a booking code.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["bank", "code", "date", "opens", "closes", "estimateText"],
        properties: {
          bank: { type: "string", enum: SetorPage.bankIds(), description: "Waste bank id." },
          code: { type: "string", minLength: 4, maxLength: 14, description: "The booking code the bank returned." },
          date: { type: "string", format: "date", description: "The booked date." },
          opens: { type: "string", maxLength: 5, description: "Opening time, HH:MM." },
          closes: { type: "string", maxLength: 5, description: "Closing time, HH:MM." },
          estimateText: { type: "string", maxLength: 20, description: "The bank's estimate, such as Rp 13.800." },
        },
      },
      execute: (args) => App.page.saveDropoff(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
