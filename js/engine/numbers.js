/** Small numeric helpers shared by the engine modules. */

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export const round1 = (n) => Math.round(n * 10) / 10;
