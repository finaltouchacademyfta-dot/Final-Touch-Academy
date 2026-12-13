/**
 * Netlify scheduled function: every 10 minutes, retry staff notifications and
 * Command Center deliveries that are due. (A long-running Node server does
 * this itself; Netlify Functions only run when called.) When notifications
 * are not configured, nothing is queued and this finishes at once.
 */
import { getConfig } from '../../src/server/config.mjs';
import { openStore } from '../../src/server/store.mjs';
import { processDue } from '../../src/server/notify.mjs';

export default async () => {
  process.env.FTA_STORE = 'blobs';
  const cfg = getConfig();
  const store = await openStore(cfg.dataDir);
  const result = await processDue(store, cfg);
  console.log(`[fta] retries: ${result.notifications} notification(s), ${result.syncs} Command Center delivery(ies)`);
};

export const config = { schedule: '*/10 * * * *' };
