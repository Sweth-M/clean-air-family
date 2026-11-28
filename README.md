# Clean Air Family Planner

A winter-smog assistant for families. Enter today's air quality and a few facts about your household, and it builds a plan for **outdoor activity, protection, indoor air and daily routines**, then shows the **impact** of following it (exposure avoided and CO₂ saved).

Built for PromptWars Virtual, Challenge 06: Urban Air Quality Assistant. A **GenAI-powered** assistant: deterministic rules decide the advice, and Gemini explains it in plain language in English, Hindi or Kannada.

**Live demo:** https://clean-air-family-2.onrender.com

![Demo: a severe-smog day for a family with a child, from inputs to plan and impact](docs/demo.gif)

## Chosen vertical and persona

**Vertical:** Urban air quality for households. **Persona:** a parent or caregiver in an Indian city during winter smog, who has to decide today whether children can play outside, how to commute, and what to do at home.

## How it works

1. **Air input.** Look up a city (live, modelled PM2.5/PM10 and hourly PM2.5 from Open-Meteo) or type PM2.5, PM10 or the AQI from a local monitor.
2. **Household context.** Children under 12, adults over 60, asthma or heart conditions, pregnancy, cooking fuel, purifier, commute mode and distance, public transport, other outdoor time.
3. **Decision engine** (`js/engine.js`, pure functions):
   - Computes the **CPCB AQI** from PM2.5/PM10 breakpoints and maps it to a category (Good → Severe).
   - Applies **sensitivity logic**: from Moderate upward, any sensitive member raises the household's level by one step (max 5).
   - Generates advice per level for outdoors, masks, indoor air and routines. Rules depend on context, e.g. cooking fuel changes kitchen advice, a purifier owner is told to run it while others get a DIY Corsi–Rosenthal box, masks for babies under 2 are discouraged.
   - Uses hourly data to find the **cleanest and dirtiest 2-hour windows** for ventilating and for unavoidable outdoor time.
   - Chooses a **commute swap** by distance and transport: walk or cycle for short trips, metro or bus where available, car pool for solo car drivers. It only suggests swaps that cut CO₂ by at least 20%.
4. **GenAI explainer** (`server/explain.js`). The server re-runs the engine on validated inputs and gives Gemini only the resulting facts, wrapped as data, with a system prompt that forbids inventing numbers or giving medical advice. Gemini returns a short summary, the top 3 actions and a "why it matters" paragraph using the computed exposure and CO₂ figures. If the AI is unavailable the full plan still shows.
5. **Impact insights.** Estimates the PM2.5 breathed during commute and outdoor time with and without the plan, and weekly CO₂ saved by the swap.

## Assumptions

All estimates are rounded and indicative. They live in `js/constants.js` so they can be reviewed and changed in one place.

- AQI categories and PM breakpoints follow India's CPCB scheme. PM readings are treated as 24-hour averages.
- Open-Meteo values are modelled (CAMS) estimates, not sensor readings, so the app tells users to cross-check a local monitor and lets them override every value.
- Emission factors (g CO₂ per passenger-km), urban speeds, breathing rates and in-vehicle exposure shares are typical round numbers.
- A well-fitted N95/FFP2 respirator is assumed to cut inhaled particles by about 60% in real-world use.
- Only commute and outdoor exposure is estimated, not indoor exposure.
- This is general guidance, not medical advice.

## Security and privacy

- Runs entirely in the browser. **No personal or health data is stored, logged or sent.** The only network call is the optional city lookup, which sends the city name to Open-Meteo.
- Strict **Content-Security-Policy** (`default-src 'none'`, scripts and styles from self only, `connect-src` pinned to two hosts). No inline scripts or styles.
- The Gemini API key lives only in a server environment variable and is sent in a header, never in the URL or the browser. The server accepts only allow-listed fields, caps bodies at 16 KB, rate-limits per client and globally, and returns generic errors that never echo upstream details.
- All dynamic text, including AI output, is written with `textContent`. There is no `innerHTML`, `eval` or `document.write` (a test enforces this).
- Inputs are validated with explicit ranges, enumerations are checked with `Object.hasOwn`, and city text is URL-encoded. Requests have a timeout, send no credentials and no referrer.
- No dependencies, so there is no supply-chain surface.

## Accessibility

Semantic landmarks and a skip link, every control labelled, grouped with `fieldset`/`legend`, error summary with links to the fields (`role="alert"`, focus moved to it), results announced via `aria-live`, focus moved to the result heading, ≥44px touch targets, visible focus rings, colour never the only signal (category text and level number are always shown), `prefers-reduced-motion` respected, responsive down to 320px.

## Efficiency

About 70 KB of application source, zero dependencies, no build step, no framework. The decision engine is a handful of arithmetic operations.

- **Static files are read and compressed once at startup** (brotli and gzip), then served from memory with an `ETag`, `Content-Length` and `304 Not Modified` support. A request costs no disk read and no compression work, and the largest script, `engine.js`, shrinks by about two thirds over the wire (19.5 KB to 6.4 KB with brotli).
- **Identical Gemini requests are answered from a server cache** (1 hour, 200 entries, successful answers only), so repeat clicks cost no API call and no wait. Failed calls are never cached.
- **The browser remembers** city lookups (10 minutes) and explanations (30 minutes) in memory only, so repeating either makes no network request. Nothing is written to storage.
- **Bounded work everywhere:** 8 s lookup timeout, 12 s per Gemini attempt within a 40 s total budget, 16 KB request cap, per-client and global rate limits.

## Testing

```bash
npm test      # Node's built-in test runner, no installs needed
npm start     # http://localhost:8080 (set GEMINI_API_KEY to enable AI explanations)
```

Over 70 tests (including one that follows the page's real import graph through the server) cover the AQI maths and edge cases, validation, window detection, commute-swap logic, level escalation, context-specific advice, impact maths (including zero-exposure), the API layer with a mocked `fetch` (success, unknown place, HTTP error, network failure, URL encoding), the GenAI path (request validation, prompt construction and injection resistance, mocked Gemini success, fallback and failures, response caching), rate limiting, HTTP size/method/type checks, the static-file allow-list, compression and `ETag` behaviour, and static checks on accessibility, CSP and repo size.

```bash
npm run check   # dependency-free quality gate: every file parses; no tabs, trailing spaces, debugger, innerHTML or console.log in browser code
npm run lint    # ESLint (pinned, fetched on demand): undefined names, unused code, shadowing, loose equality
npm run typecheck  # TypeScript checks the JSDoc types in js/ with strictNullChecks (no build step)
npm run verify  # check + tests
```

GitHub Actions runs both on every push.

## Project layout

```
index.html            page, CSP, form
css/styles.css        accessible styling
js/constants.js       CPCB tables, emission/exposure assumptions
js/engine.js          public entry point: buildPlan and re-exports
js/engine/aqi.js        CPCB AQI maths and category bands
js/engine/validation.js form validation and normalisation
js/engine/windows.js    cleanest and dirtiest hours of the day
js/engine/impact.js     exposure and CO2 estimates, commute swap choice
js/engine/numbers.js    small numeric helpers
js/engine/advice.js     which recommendations apply at each level
js/engine/types.js      JSDoc type definitions
js/api.js             Open-Meteo lookup and parsing
js/explain.js         browser client for the explainer
js/memo.js            in-memory memo with expiry
js/dom.js             DOM helpers (textContent only)
js/form-errors.js     accessible validation display and focus
js/render.js          renders the plan and impact
js/app.js             state and event wiring
server.js             composes the modules below into the HTTP server
server/http.js        responses, JSON body reader, client id
server/static.js      in-memory compressed static files
server/explain.js     validation, prompt building, Gemini call and fallback
server/cache.js       TTL cache for Gemini answers
server/ratelimit.js   per-client and global limiter
server/secrets.js     API key lookup (env var or secret file)
scripts/check.js      dependency-free quality gate
tests/                engine, api, html/security, explain, performance and UI tests
tests/helpers/fake-dom.js  tiny DOM stand-in so the UI modules are tested without a browser
eslint.config.js      lint rules (no plugins)
jsconfig.json         type-check settings for the JSDoc types
Dockerfile            container image with a health check
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for how the pieces fit together.

## Gen AI usage

- **Gemini** (Google AI Studio API, model set by `GEMINI_MODEL`, default `gemini-3.6-flash`) generates the plain-language family explanation and the "why it matters" impact narrative, in English, Hindi or Kannada. Facts come only from the rule engine, so health guidance is never model-invented.
- **Claude** (Anthropic) was used during development to design the logic, write code and tests, and draft this README.

## Deploy (one URL for app and API)

The Dockerfile works on any container host. The live demo runs on Render:

1. Create a Web Service from the repo (Docker runtime, free plan).
2. Add the key as an environment variable named `GEMINI_API_KEY`, or as a Secret File with that name.
3. Deploy. The container reports its own health through a Docker `HEALTHCHECK`.

On Google Cloud Run:

```bash
gcloud run deploy clean-air-family --source . --region asia-south1 \
  --allow-unauthenticated --set-env-vars GEMINI_API_KEY=YOUR_KEY
```

Get a key from Google AI Studio. Without a key the app still works and the explainer button reports that AI is not configured.

## Data credit

Air-quality data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
