import { useEffect, useState } from 'react';
import { api } from './api';
import type { Airport, HotelCity } from './types';

let airportsP: Promise<Airport[]> | undefined;

export const loadAirports = () => (airportsP ??= api.get<Airport[]>('/meta/airports', { cache: 'no-store' }).then((d) => d ?? []));

export function useAirports() {
  const [a, setA] = useState<Airport[]>([]);
  useEffect(() => { void loadAirports().then(setA).catch(() => setA([])); }, []);
  return a;
}

/** Hotels have no data source yet (Fly4all marks them "Soon"). */
export function useHotelCities(): HotelCity[] {
  return [];
}
