/** Finds the Gemini API key without ever exposing it: environment variable or a Render Secret File. */
import { readFileSync } from 'node:fs';

const SECRET_FILE_PATHS = Object.freeze(['/etc/secrets/GEMINI_API_KEY', '/etc/secrets/gemini_api_key', '/etc/secrets/gemini-api-key']);
const SYSTEM_VARS = /^(PATH|HOME|HOSTNAME|PWD|SHLVL|TERM|LANG|PORT|WEB_CONCURRENCY|NODE_ENV|NODE_VERSION|YARN_VERSION|IS_PULL_REQUEST|OLDPWD|_|RENDER.*)$/;

const fromEnvironment = (env) => String(env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY ?? '').trim();

/**
 * Reads the API key from the environment, or from a Render "Secret File" when the
 * variable is not set. Tolerates stray whitespace and a common alternative name.
 * @returns {string} the key, or '' when none is configured
 */
export function readApiKey(env = process.env, readText = (path) => readFileSync(path, 'utf8')) {
  const fromEnv = fromEnvironment(env);
  if (fromEnv) return fromEnv;
  for (const path of SECRET_FILE_PATHS) {
    try {
      const text = String(readText(path)).trim();
      if (text) return text;
    } catch {
      // file not present: try the next location
    }
  }
  return '';
}

/** Where the key came from, for startup diagnostics (never the key itself). */
export function keySource(env = process.env, readText) {
  if (fromEnvironment(env)) return 'environment variable';
  return readApiKey({}, readText) ? 'secret file' : 'none';
}

/** Names (never values) of custom environment variables, for startup diagnostics. */
export function customEnvNames(env = process.env) {
  return Object.keys(env).filter((k) => !SYSTEM_VARS.test(k)).sort();
}
