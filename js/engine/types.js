/**
 * Shared type definitions for the decision engine (documentation only, no runtime code).
 */
/**
 * @typedef {Object} HouseholdInput  Raw form values (strings or numbers); validateInput normalises them.
 * @property {number|string} [pm25]  PM2.5 in µg/m³
 * @property {number|string} [pm10]  PM10 in µg/m³
 * @property {number|string} [aqi]   AQI entered directly
 * @property {boolean} [youngChildren]  children under 12 live here
 * @property {boolean} [seniors]        adults over 60
 * @property {boolean} [condition]      asthma, lung or heart condition
 * @property {boolean} [pregnant]
 * @property {boolean} [purifier]       the home has an air purifier
 * @property {string} [cooking]         key of COOKING_FUELS
 * @property {string} [mode]            key of MODES (how the household usually travels)
 * @property {number|string} [distanceKm]
 * @property {number|string} [daysPerWeek]
 * @property {string} [publicTransport] key of PUBLIC_TRANSPORT
 * @property {number|string} [outdoorMinutes]
 *
 * @typedef {Object} HourlyReading  One hour of modelled PM2.5.
 * @property {number} hour  0 to 23
 * @property {number} pm25
 *
 * @typedef {Object} Impact  Exposure and emissions estimate for the plan.
 * @property {number} baselineUg  PM2.5 breathed on an unchanged day (µg)
 * @property {number} planUg      PM2.5 breathed when the plan is followed (µg)
 * @property {number} reductionPct  signed: positive means lower exposure
 * @property {number} weeklyCo2SavedKg
 * @property {boolean} swap         a commute swap is suggested
 * @property {boolean} maskApplied  the estimate assumes a well-fitted N95
 *
 * @typedef {Object} Plan  The result of a successful buildPlan call.
 * @property {number} aqi
 * @property {{label: string}} band  CPCB category
 * @property {number} level          0 to 5, raised one step for sensitive households
 * @property {string} headline
 * @property {string} summary
 * @property {{id: string, title: string, items: {text: string}[]}[]} sections
 * @property {Impact} impact
 * @property {string} disclaimer
 */

export {};
