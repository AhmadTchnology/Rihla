import { db } from '../store';
import { round2 } from './rand';
import type { Viewer } from '../types';

export type Service = 'flights' | 'hotels';

/** Admin adjustment first (can be negative), then the agency discount if the viewer is an active agency. */
export function applyPricing(service: Service, base: number, viewer?: Viewer) {
  const adj = service === 'flights' ? db.settings.flightsAdjustPct : db.settings.hotelsAdjustPct;
  const publicPrice = base * (1 + adj / 100);
  const agency = viewer?.agency;
  const discount = viewer?.user.role === 'agency' && agency?.status === 'active' ? agency.discountPct : 0;
  return { publicPrice: round2(publicPrice), price: round2(publicPrice * (1 - discount / 100)), discountPct: discount };
}

export const isAgencyRate = (viewer?: Viewer) =>
  viewer?.user.role === 'agency' && viewer.agency?.status === 'active';
