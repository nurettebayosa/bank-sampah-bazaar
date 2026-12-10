// Starts the page. site-actions.js imports App by this same URL.
import { BagStore } from "./bag.js";
import { SetorPage } from "./setor-page.js";

export class App {
  static page = null;

  static start() {
    const browser = typeof document !== "undefined";
    let storage = null;
    try {
      storage = browser ? window.localStorage : null;
    } catch {
      storage = null;
    }
    App.page = new SetorPage(browser ? document : null, new BagStore(storage));
    if (browser) {
      App.page.render();
    }
    return App.page;
  }
}

App.start();
