# Architecture

The app separates **deciding** from **explaining** so the health guidance is always checkable.

```
 browser                                   server
 -------                                   ------
 form -> js/app.js
   |        |  city name only
   |        +---------------------> Open-Meteo (geocoding + air quality)
   v
 js/engine.js  (pure rules, CPCB AQI)          POST /api/explain
   |  plan shown immediately                       |
   +---- facts + language ------------------------> server/explain.js
                                                   |  1. validate and allow-list the body
                                                   |  2. re-run js/engine.js on the validated input
                                                   |  3. cache lookup (same plan + language = same answer)
                                                   |  4. Gemini gets only the resulting facts
                                                   v
                                          Gemini API (model + fallbacks)
```

## Principles

- **The engine is pure.** `js/engine.js` has no DOM, network or storage. The same function builds the plan in the browser and, again, on the server before the model is called.
- **The model never receives client text as instructions.** The server rebuilds the facts from validated numbers and flags, so Gemini cannot be steered into inventing advice or figures.
- **Fail soft.** If lookup or AI fails, the plan still renders and the page says what happened.
- **Nothing is persisted.** Caches live in memory (browser tab or server process) and expire.

## Browser modules

| Module | Responsibility |
| --- | --- |
| `js/app.js` | Page state and event handlers only |
| `js/engine.js` and `js/engine/*` | The pure engine: AQI maths, validation, cleanest hours, impact, advice |
| `js/render.js`, `js/form-errors.js`, `js/dom.js` | Rendering, accessible error display, `textContent`-only DOM helpers |
| `js/api.js`, `js/explain.js`, `js/memo.js` | Open-Meteo lookup, explainer client, in-memory memo |

## Server modules

| Module | Responsibility |
| --- | --- |
| `server.js` | Routing and composition only |
| `server/http.js` | Security headers, JSON responses, size-capped body reader, client id |
| `server/static.js` | Public files read and compressed once; ETag, 304, brotli/gzip; exact-match allow-list |
| `server/explain.js` | Request validation, prompt, model fallback and timeouts, response parsing |
| `server/cache.js` | Expiring, size-capped cache for successful Gemini answers |
| `server/ratelimit.js` | Per-client and global request limits |
| `server/secrets.js` | API key from environment or Render secret file, never logged |

## Security notes

Strict CSP (`script-src 'self'`), no `innerHTML`, validated inputs, rate limiting, request size cap, key kept server-side, upstream errors scrubbed before logging. `npm run check` fails the build if `innerHTML` appears in browser code.
