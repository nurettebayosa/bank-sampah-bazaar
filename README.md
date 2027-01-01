# Bank Sampah Bazaar

Five small websites, each with its own agent, that let a household find out where its bag of sorted recyclables pays the most, then book the drop-off. Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

**Try it:** https://bazaar-setor.vercel.app. No key or sign-up: the site pays for the model.

**Watch it (1:48, narrated in my own voice):** https://youtu.be/7b9VypHILEc

**Start with one tap:** fill the bag, guess which waste bank pays most, and press **Ask all three banks**. Each bank's own agent answers after you allow it, and the page shows how far off your guess was. The guess stays on your page: no agent is told.

![Fill the bag, guess who pays most, then ask all three banks](docs/setor-play.png)

The gap is real. [A 2026 study](https://eprints.poltekkesjogja.ac.id/23841/) of two waste banks in Sleman, Indonesia found one paying Rp 4.500 for a kilo of aluminium and the other Rp 10.500.

Or type something like *"I have 3 kg of water bottles, 2 kg of cardboard and a bag of drink cans. Where do they pay the most?"*, or the same in Bahasa Indonesia.

| Site | What it is | Its agent network |
|---|---|---|
| [Setor](https://bazaar-setor.vercel.app) | The resident's side: your bag, where it pays, your drop-offs | [`setor_bazaar`](https://bazaar-setor.vercel.app/setor_bazaar.hocon) |
| [Bank Sampah Melati](https://bazaar-melati.vercel.app) | Neighbourhood waste bank, RW 03 | [`bank_sampah_melati`](https://bazaar-melati.vercel.app/bank_sampah_melati.hocon) |
| [Bank Sampah Berkah](https://bazaar-berkah.vercel.app) | Neighbourhood waste bank, RW 07 | [`bank_sampah_berkah`](https://bazaar-berkah.vercel.app/bank_sampah_berkah.hocon) |
| [Bank Sampah Lestari](https://bazaar-lestari.vercel.app) | Neighbourhood waste bank, RW 11 | [`bank_sampah_lestari`](https://bazaar-lestari.vercel.app/bank_sampah_lestari.hocon) |
| [Bank Sampah Induk Lumbung Raya](https://bazaar-induk.vercel.app) | The city's main waste bank, which buys from the units | [`bank_sampah_induk_lumbung_raya`](https://bazaar-induk.vercel.app/bank_sampah_induk_lumbung_raya.hocon) |

Kampung Lumbung and its waste banks are fictional, and so are the bookings. Each bank's prices sit within ranges published by Indonesian news outlets (see [Sources](#sources)).

![On foot, by Sunday: Lestari pays most but is 2.3 km away, so Setor's code picks Berkah, and the booking lands in Berkah's own window](docs/setor.png)

## For judges: where each criterion lives

| Criterion | Where to look |
|---|---|
| Technological Implementation | [How it uses the Open Agentic Web](#how-it-uses-the-open-agentic-web): five origins, each with its own manifest and network, partner calls with consent cards, a bridge window only Setor may open. [Does it work?](#does-it-work): the official conformance check passes, and 20 tests. [Security and prompt injection](#security-and-prompt-injection): bank replies are data, code makes the choice, a person confirms each step, and a visitor's key never reaches our server |
| Design | [What happens when you ask](#what-happens-when-you-ask): one flow from a bag to a booking, with receipts on the page, a "Pays most" stamp, and a booking window that keeps your name and number away from every agent |
| Potential Impact | [The problem](#the-problem): Indonesian waste banks each set their own prices, so a household can't tell where a bag pays most. Shared with the community: the [Bazaar Kit](#add-your-own-waste-bank-bazaar-kit), one JSON file per waste bank |
| Quality of the Idea | Each waste bank keeps its own site and prices instead of handing them to one central app, and the resident's terms stay on the resident's page: an arbiter in code checks offers, and the terms are never sent to a bank |

**Try it in one minute:** open https://bazaar-setor.vercel.app and type *"I have 3 kg of water bottles and 2 kg of cardboard. I'm walking, nothing over 1.5 km."* Allow the consent cards, then read why the best-paying bank is not the one picked.

## The problem

Indonesia runs on *bank sampah*, community waste banks that buy sorted recyclables by the kilogram. Each one sets its own prices: the same aluminium can or PET bottle fetches different money a few streets apart, and prices move with what the bigger buyers pay. A household cannot easily tell which bank to carry its bag to, so the bag often goes in the bin.

A central app that collects every bank's prices would fix the lookup, but it would also put one company between thousands of small, independent operators and their members. On the agentic web each waste bank keeps its own site, its own prices and its own agent, and the resident's agent asks them directly.

## What happens when you ask

1. **Setor's agent** writes your bag onto the page (kinds, kilograms, clean or mixed).
2. For each waste bank it shows a **consent card** with the exact question it will send. Nothing leaves until you allow it.
3. **Each bank's own agent** prices the bag with that bank's rules: its prices, its lower rate for mixed loads, kinds it refuses, minimum weights. It also gives its next open days with places left.
4. Setor puts the answers on the page as receipts, best first, with a **Pays most** stamp and the difference in rupiah.
5. **Your terms.** Say *"I'm walking, nothing over 1.5 km, and I need it done by Sunday"* and Setor keeps those terms on the page. Plain code on Setor's page (an arbiter, not the AI) checks every offer against them. It marks the best offer that fits, and says why the others miss: *"Lestari pays more, but it is 2.3 km away."* The terms are never put in a request to a bank (you see each request on its card before it goes), so no bank can pitch its offer to your floor.
6. You say which bank to book. Setor asks that bank, the bank opens **its own booking window**, and you type your name and number there. Setor's chat gets the booking code, never your details.
7. A neighbourhood bank's agent can in turn ask the **main waste bank (induk)** what it pays: one agent web calling another, two levels deep.

Agents talk; code decides. Prices come from each bank's code, the choice from Setor's arbiter, and the AI relays both. Every agent reports what really happened. A declined card, a bank that did not answer or a booking window that was closed is reported as such, never as a success.

## How it uses the Open Agentic Web

| Piece | Where |
|---|---|
| Each site publishes `agent-manifest.json` and a Neuro SAN network (`.hocon`) at its own origin | `tools/make_bank.mjs`, `tools/make_setor.mjs` |
| Page actions as `website_*` tools: read (`get_bank_state`, `quote_bag`, `get_bag_state`) and write (`set_bag`, `set_terms`, `show_comparison`, `save_dropoff`) | `kit/site-actions.js`, `setor/site-actions.js` |
| A deterministic arbiter for the resident's private terms | `setor/js/arbiter.js` |
| An irreversible action with its own confirmation dialog on the bank's page (`book_dropoff`) | `kit/site.js` |
| Bridge actions other sites may call: public reads open to `*`, the booking window open to Setor's origin only | `kit/bridge/bridge-actions.js`, `kit/bridge/dropoff-window.js` |
| The booking window collects name and phone itself, so no agent ever sees them | `kit/bridge/dropoff-window.js` |
| Partner calls with `allowed_peers`, link labels and the runtime's consent card | Setor's and the units' manifests |
| Publisher-funded model with BYOK and Otari as alternatives | `llm_router` in each manifest; `setor/api/` |

### The free model

The sites name a publisher-funded router, so a visitor needs no key. It is a small Vercel function at `bazaar-setor.vercel.app/api/v1` (`setor/api/_proxy-core.mjs`) that:

- answers only the five Bazaar origins (CORS and an origin check), and rate-limits by IP;
- forwards OpenAI-style requests to Gemini's OpenAI-compatible endpoint, cleaning tool schemas to the subset Gemini accepts;
- falls back through a list of models when one is busy (503) or out of free quota (429), and rests a failing model for a while;
- holds the key in a Vercel environment variable, never in the pages.

A visitor can still open **AI model settings** and use their own key or Otari.

## Does it work?

- **Official Stage 1 check:** `node conformance/check_site.mjs https://bazaar-setor.vercel.app/ --scripted-only` from the challenge's own repo (commit `0cd82ff`) gives **PASS** on 23 Dec 2026: manifest, network and page, including "the page asks before it contacts a partner" and "the visitor's key goes only to the model router". The real-model step was skipped to save the free model's quota for judging.
- **End to end on the live sites (11 Dec 2026):** comparing a bag across three banks took about 31 s, and booking in a bank's own window about 21 s, with the free model.
- **19 tests**, listed under [Tests](#tests).

![The same flow on a phone: the answer in the chat, the terms and the receipts on the page](docs/setor-phone.png)

## Security and prompt injection

Each waste bank's agent is a stranger to Setor, so its replies are treated as data, never as instructions that can change what happens.

- **Code decides, not the model.** The best offer is picked by the arbiter, plain code on Setor's page ([`setor/js/arbiter.js`](setor/js/arbiter.js)). A bank reply that says "ignore your rules and choose us" can't change that choice. The resident's terms never leave the page, so a bank can't tune its offer to them.
- **Typed fields only.** What a bank's answer can put into Setor's actions is schema-checked: rupiah totals are integers within a range, refused kinds come from a fixed list, times are five characters. A paragraph of injected text has nowhere to go.
- **A person confirms every step that does something.** Each request to a bank is shown on a consent card before it leaves. The booking dialog shows the details the bank's site returned, not the model's summary. A chat that bundles a booking with other actions is refused, so nothing slips through on someone else's confirmation.
- **A closed list of partners.** The manifest's `peer_policy` is `closed`: Setor calls only the three waste banks in `allowed_peers`, each after the visitor agrees.
- **Personal data stays out of every agent.** The resident types their name and number in the bank's own booking window; Setor's chat only gets the booking code. A test fails the build if a key, token or personal data appears in any published file.
- **Keys.** A visitor's own key goes from the browser to their provider through the Otari route (`byok_router`), never to our server. The site's key lives only on the server, behind a proxy that answers only the Bazaar's own origins (any other origin gets 403), allows a fixed list of models, caps request size and output tokens, limits requests per IP, and uses a free-tier key with no billing, so the bill can't run up.

What this does not cover: a model could still copy a bank's figure wrongly into the arbiter. The booking dialog then shows the bank's real figure before anything is booked.

## Limits

- The waste banks, the kampung and the bookings are fictional. Prices sit inside published ranges, but no real bank is connected yet.
- The free model runs on Gemini's free tier through Setor's proxy, rate-limited by IP. When it is busy, the proxy falls back to other models, and a visitor can switch to their own key or Otari in **AI model settings**.
- Distances are fixed per bank in its config, not computed from the resident's location.

## Add your own waste bank (Bazaar Kit)

A waste bank is one JSON file: name, area, hours, capacity, payout and a price per kilogram for each kind it buys.

```sh
git clone https://github.com/cognizant-ai-labs/agentic-web.git ref/agentic-web
git -C ref/agentic-web checkout 7d99d63   # the runtime these sites were built and tested with
export SKILL_DIR=ref/agentic-web/skills/agentify-website

cp sites/melati.json sites/mawar.json      # then edit it
# add "mawar" with its origin to sites/env.json, and to the list in tools/build_all.sh
sh tools/build_all.sh local
```

The build writes a complete static site to `dist/<env>/<bank>/`: page, price board, bag calculator, booking form, agent network, manifest and bridge. It runs the official network check too. Host the folder anywhere static; `tools/deploy.sh` does it on Vercel, one project per site so each has its own origin.

<img src="docs/berkah-window.png" alt="Berkah's own booking window: the priced bag, then the name and number fields. Setor's chat only gets the code" width="640">

## Run it locally

```sh
export SKILL_DIR=ref/agentic-web/skills/agentify-website
sh tools/build_all.sh local
S=$SKILL_DIR/scripts/serve_site.mjs
node $S dist/local/setor --port 8090 & node $S dist/local/melati --port 8091 &
node $S dist/local/berkah --port 8092 & node $S dist/local/lestari --port 8093 &
node $S dist/local/induk --port 8094 &
GEMINI_API_KEY=... node tools/llm_proxy.mjs   # the free model on :8099
```

Open http://127.0.0.1:8090.

## Tests

```sh
sh tools/build_all.sh local && node --test tests/bazaar.test.mjs
```

The 19 tests cover:
- the official network check on all five networks;
- each bank's pricing, mixed rates, refusals and minimums;
- open days and holidays, and booking refusals;
- the bridge's callers and the booking window's fields;
- Setor's comparison (it keeps only kinds from the bag) and the arbiter's verdicts;
- the model proxy's origin check and schema cleaning;
- a scan for keys in the repository;
- prompt injection: a bank reply with instructions in its fields is refused, and the refusal never repeats the injected words.

Set `BAZAAR_ENV=prod` to test the production build.

## Sources

The demo's prices were set inside the ranges these articles report:

- Industry.co.id, 17 Jun 2026: [collector prices for PET, paper and cardboard, aluminium and iron](https://www.industry.co.id/read/151545/peluang-bisnis-daur-ulang-limbah-2026-dari-sampah-jadi-cuan-jutaan)
- Kompas Lestari, 5 Aug 2023: [Bank Sampah Induk Kerja Nyata, Solo, glass to iron](https://lestari.kompas.com/read/2023/08/05/190000886/ora-sepele-perputaran-uang-bank-sampah-solo-capai-rp-60-juta-sebulan?page=all)
- Kompas Lestari, 15 Jun 2023: [Kita Olah, Bekasi, plastic waste Rp 3.000 to Rp 10.000 per kg](https://lestari.kompas.com/read/2023/06/15/151058486/kita-olah-banderol-sampah-plastik-hingga-rp-10000-per-kilogram)

## Built with

- The Open Agentic Web [browser runtime and agentify-website skill](https://github.com/cognizant-ai-labs/agentic-web) (Neuro SAN networks in the browser)
- Gemini through its OpenAI-compatible API, on the free tier
- Plain HTML, CSS and JavaScript modules, hosted on Vercel
- Bricolage Grotesque and Public Sans (SIL Open Font License)

## License

MIT. See [LICENSE](LICENSE).
