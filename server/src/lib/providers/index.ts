import type { FlightOffer, PaxCounts, ProviderName, SearchParams } from '../../types';
import { HttpError } from '../errors';
import { safararaProvider } from './safarara';
import { shatiProvider } from './shati';
import type { Provider, Rates } from './types';

export const providers: Record<ProviderName, Provider> = { shati: shatiProvider, safarara: safararaProvider };
export const configuredProviders = (): Provider[] => Object.values(providers).filter((p) => p.configured());

/** The same physical flights with the same baggage, whoever sells them. */
const itineraryKey = (o: FlightOffer) => [
  ...o.segments.map((s) => {
    const code = s.airlineCode ?? '';
    const number = (s.flightNumber ?? '').toUpperCase().replace(new RegExp(`^${code}[ -]?`), '').replace(/^0+/, '');
    return `${code}${number}@${s.departAt}:${s.from}-${s.to}`;
  }),
  (o.baggage ?? '').replace(/\s/g, '').toUpperCase(),
].join('|');

/**
 * Ask every configured provider at once. One failing provider does not hide the other's flights; the search
 * fails only when all of them do. Identical itineraries keep the cheaper offer.
 */
export async function searchAll(p: SearchParams, pax: PaxCounts, rates: Rates): Promise<{ offers: FlightOffer[]; errors: string[] }> {
  if (!configuredProviders().length) throw new HttpError(503, 'Flight search is not configured', 'PROVIDER_NOT_CONFIGURED');
  const usable = configuredProviders().filter((x) => x.supports(pax));
  if (!usable.length) throw new HttpError(400, 'This group cannot be booked online. Please contact us.', 'TOO_MANY_PASSENGERS');
  const results = await Promise.allSettled(usable.map((x) => x.search(p, pax, rates)));
  const errors: string[] = [];
  const best = new Map<string, FlightOffer>();
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      errors.push(`${usable[i].name}: ${r.reason instanceof Error ? r.reason.message : r.reason}`);
      return;
    }
    for (const o of r.value) {
      const key = itineraryKey(o);
      const cur = best.get(key);
      if (!cur || o.price < cur.price) best.set(key, o);
    }
  });
  if (errors.length === usable.length) throw (results[0] as PromiseRejectedResult).reason;
  return { offers: [...best.values()].sort((a, b) => a.price - b.price), errors };
}
