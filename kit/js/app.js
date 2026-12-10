// Starts the page. site-actions.js and site.js import App by this same URL, so the
// assistant and the page's own forms share one page object.
import { BankPage } from "./bank-page.js";

export class App {
  /** The page object, or null outside a browser. */
  static page = null;

  /**
   * Render the page into the document.
   *
   * :return: The page object.
   */
  static start() {
    App.page = new BankPage(typeof document === "undefined" ? null : document);
    if (App.page.doc) {
      App.page.render();
    }
    return App.page;
  }
}

App.start();
