import { createMemo } from './memo.js';

/** Client for the AI explainer. Falls back gracefully: the deterministic plan is always shown. */
export class ExplainError extends Error {}

/** Same plan and language give the same answer, so repeat clicks reuse it instead of calling the API. */
const answers = createMemo({ ttlMs: 30 * 60 * 1000, max: 12 });

/**
 * @param {{input:object, hourly:object[]|null, place:string, language:string}} args
 * @param {typeof fetch} [fetchImpl]
 */
export async function requestExplanation({ input, hourly, place, language }, fetchImpl = globalThis.fetch, memo = answers) {
  const payload = JSON.stringify({ input, hourly, place, language });
  const remembered = memo.get(payload);
  if (remembered) return remembered;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);
  try {
    const res = await fetchImpl('/api/explain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      credentials: 'omit',
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ExplainError(typeof data.error === 'string' ? data.error : 'The AI explanation is unavailable right now.');
    if (typeof data.text !== 'string' || !data.text.trim()) throw new ExplainError('The AI returned an empty answer.');
    memo.set(payload, data.text);
    return data.text;
  } catch (err) {
    if (err instanceof ExplainError) throw err;
    throw new ExplainError('Could not reach the AI explainer. The plan above still applies.');
  } finally {
    clearTimeout(timer);
  }
}
