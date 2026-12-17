/**
 * Resolves public asset URLs correctly in Vite and Node.js.
 *
 * Vite supplies BASE_URL during development and production builds.
 * Direct Node.js execution (e.g. tsx tests) falls back to '/'.
 */
const BASE_URL = import.meta.env?.BASE_URL ?? '/';

export function assetUrl(path: string): string {
  const normalizedPath = path.replace(/^\/+/, '');

  const normalizedBase = BASE_URL.endsWith('/')
    ? BASE_URL
    : `${BASE_URL}/`;

  return `${normalizedBase}${normalizedPath}`;
}