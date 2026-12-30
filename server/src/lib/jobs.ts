import { pruneOld } from '../db/offers';
import { pollOrders, retryUnsentEmails } from './bookingService';

const timers: NodeJS.Timeout[] = [];

/** Run a job repeatedly without overlapping itself. */
function every(ms: number, name: string, job: () => Promise<unknown>) {
  let running = false;
  timers.push(setInterval(() => {
    if (running) return;
    running = true;
    void job().catch((e) => console.error(`[jobs] ${name} failed:`, e instanceof Error ? e.message : e)).finally(() => { running = false; });
  }, ms));
}

export function startBackgroundJobs(): void {
  every(60_000, 'booking emails', retryUnsentEmails);
  every(60_000, 'order status', pollOrders);
  every(60 * 60_000, 'cache cleanup', pruneOld);
}

export function stopBackgroundJobs(): void {
  timers.splice(0).forEach(clearInterval);
}
