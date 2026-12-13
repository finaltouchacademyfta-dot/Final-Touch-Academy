#!/usr/bin/env node
/**
 * Retry staff notifications and Command Center deliveries that are due.
 * The running server also retries every minute; use this from a scheduler
 * (cron) on hosts where the server process may sleep.
 *
 *   node --env-file=.env scripts/retry-notifications.mjs
 */
import { getConfig } from '../src/server/config.mjs';
import { openStore, closeStore } from '../src/server/store.mjs';
import { processDue } from '../src/server/notify.mjs';

const cfg = getConfig();
const store = await openStore(cfg.dataDir);
const result = await processDue(store, cfg);
console.log(`Processed ${result.notifications} notification(s) and ${result.syncs} Command Center delivery(ies).`);
closeStore();
