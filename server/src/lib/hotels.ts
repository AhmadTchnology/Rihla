import { hotels, hotelCities, type Hotel, type Room } from '../data/hotels';
import { rng } from './rand';

export interface HotelQuery {
  cityId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
}

export const nightsBetween = (a: string, b: string) =>
  Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86400000));

/** Nightly multiplier for the stay (weekends and short notice cost more). Deterministic per hotel+date. */
function seasonFactor(hotelId: string, checkIn: string): number {
  const r = rng(`${hotelId}|${checkIn}`);
  const dow = new Date(`${checkIn}T00:00:00Z`).getUTCDay();
  return (0.94 + r() * 0.14) * (dow === 4 || dow === 5 ? 1.07 : 1);
}

export function stayRoom(hotel: Hotel, room: Room, q: HotelQuery) {
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const nightly = Math.round(room.nightly * seasonFactor(hotel.id, q.checkIn));
  return { nights, nightly, base: nightly * nights * q.rooms };
}

export function searchHotels(q: HotelQuery) {
  const city = hotelCities.find((c) => c.id === q.cityId);
  const list = hotels.filter((h) => h.cityId === q.cityId).map((h) => {
    const std = stayRoom(h, h.rooms[0], q);
    return { hotel: h, nightlyBase: std.nightly, baseTotal: std.base, nights: std.nights };
  });
  return { city, list };
}

export function findHotel(id: string) {
  return hotels.find((h) => h.id === id);
}
