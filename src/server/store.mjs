/**
 * The enquiry store. On Netlify enquiries are kept in Netlify Blobs (the
 * functions there have no lasting disk); elsewhere in SQLite in DATA_DIR.
 * The choice is made at build time by astro.config.mjs; FTA_STORE=blobs or
 * FTA_STORE=sqlite overrides it (for scripts and tests).
 */
export { STAGES, STAGE_LABELS, dedupeHash, toRecord } from './store-common.mjs';

let instance = null;

export function storeDriver() {
  const forced = process.env.FTA_STORE;
  if (forced === 'blobs' || forced === 'sqlite') return forced;
  // eslint-disable-next-line no-undef
  return typeof __FTA_STORE__ !== 'undefined' ? __FTA_STORE__ : 'sqlite';
}

export async function openStore(dataDir) {
  if (instance) return instance;
  instance = storeDriver() === 'blobs'
    ? (await import('./store-blobs.mjs')).openBlobsStore()
    : await (await import('./store-sqlite.mjs')).openSqliteStore(dataDir);
  return instance;
}

export function closeStore() {
  if (instance) { instance.close?.(); instance = null; }
}
