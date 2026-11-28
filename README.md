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

About 40 KB of source, zero dependencies, no build step, no framework. Engine work is a handful of arithmetic operations. One lookup makes two small requests with an 8 s timeout.

## Testing

```bash
npm test      # Node's built-in test runner, no installs needed
npm start     # http://localhost:8080 (set GEMINI_API_KEY to enable AI explanations)
```

50 tests cover the AQI maths and edge cases, validation, window detection, commute-swap logic, level escalation, context-specific advice, impact maths (including zero-exposure), the API layer with a mocked `fetch` (success, unknown place, HTTP error, network failure, URL encoding), the GenAI path (request validation, prompt construction and injection resistance, mocked Gemini success and failures, rate limiting, HTTP size/method/type checks, static-file allow-list), and static checks on accessibility, CSP and repo size. GitHub Actions runs them on every push.

## Project layout

```
index.html          page, CSP, form
css/styles.css      accessible styling
js/constants.js     CPCB tables, emission/exposure assumptions
js/engine.js        pure decision engine
js/api.js           Open-Meteo lookup and parsing
js/app.js           DOM glue
tests/              engine, api and html/security tests
server.js           static server + POST /api/explain
server/explain.js   validation, prompt building, Gemini call
server/ratelimit.js per-client and global limiter
js/explain.js       browser client for the explainer
Dockerfile          Cloud Run image
```

## Gen AI usage

- **Gemini** (Google AI Studio API, model set by `GEMINI_MODEL`, default `gemini-3.6-flash`) generates the plain-language family explanation and the "why it matters" impact narrative, in English, Hindi or Kannada. Facts come only from the rule engine, so health guidance is never model-invented.
- **Claude** (Anthropic) was used during development to design the logic, write code and tests, and draft this README.

## Deploy (Google Cloud Run, one URL for app and API)

```bash
gcloud run deploy clean-air-family --source . --region asia-south1 \
  --allow-unauthenticated --set-env-vars GEMINI_API_KEY=YOUR_KEY
```

Get a key from Google AI Studio. Without a key the app still works and the explainer button reports that AI is not configured.

## Data credit

Air-quality data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
