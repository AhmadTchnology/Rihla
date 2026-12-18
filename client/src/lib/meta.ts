import { useEffect, useState } from 'react';
import { api } from './api';
import type { Airport, HotelCity } from './types';

let airportsP: Promise<Airport[]> | undefined;
let citiesP: Promise<HotelCity[]> | undefined;

export const loadAirports = () => (airportsP ??= api.get<Airport[]>('/meta/airports').then((d) => d ?? []));
export const loadHotelCities = () => (citiesP ??= api.get<HotelCity[]>('/meta/hotel-cities').then((d) => d ?? []));

export function useAirports() {
  const [a, setA] = useState<Airport[]>([]);
  useEffect(() => { void loadAirports().then(setA).catch(() => setA([])); }, []);
  return a;
}
export function useHotelCities() {
  const [a, setA] = useState<HotelCity[]>([]);
  useEffect(() => { void loadHotelCities().then(setA).catch(() => setA([])); }, []);
  return a;
}
