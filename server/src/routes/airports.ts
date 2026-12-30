import { Router } from 'express';
import { z } from 'zod';
import { airportByCode } from '../data/airports';
import { shatiProvider } from '../lib/providers/shati';

const router = Router();

const searchSchema = z.object({
  q: z.string().trim().toUpperCase().min(1).max(10),
});

/** Compute a future date (today + 14 days) for the probe search. */
const futureDate = () => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

/** Check if an airport code is valid via the Shati API.
 *  Codes in the local list are reported fromLocal; other codes are probed
 *  against Shati (search from BGW to the code). A code is considered
 *  available when Shati accepts the location (no error).
 */
router.get('/check', async (req, res) => {
  try {
    const { q } = searchSchema.parse(req.query);
    const code = q.toUpperCase();

    // 1. Check local airport list first
    const localAirport = airportByCode.get(code);
    const fromLocal = !!localAirport;

    // 2. If not local, ask Shati: does it accept this location code?
    let shatiAvailable = false;
    let shatiError: string | null = null;

    if (!fromLocal) {
      try {
        // Search from BGW to the code. An invalid location makes Shati
        // return an error (e.g. 1020022); a valid location yields a
        // (possibly empty) result without throwing.
        await shatiProvider.search({ from: 'BGW', to: code, date: futureDate() }, { adults: 1, children: 0, infants: 0 }, {});
        shatiAvailable = true;
      } catch (e: any) {
        shatiError = e?.message || 'Shati check failed';
      }
    }

    res.json({ code, fromLocal, fromShati: shatiAvailable, ...(shatiError ? { shatiError } : {}) });
  } catch (e: any) {
    res.status(400).json({ error: 'Invalid query', code: 'BAD_INPUT', fields: ['q'] });
  }
});

export default router;
