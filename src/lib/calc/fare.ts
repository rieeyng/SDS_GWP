/**
 * Taxi fare estimate (one way, one taxi), Dubai Taxi meter model:
 *
 *   fare = start fare + per-km rate × road km + waiting rate × minutes waiting
 *          + Salik per gate × gates          (never below the minimum fare)
 *
 * Until a routing service is connected, road distance is estimated as the
 * straight-line distance × a road factor (default 1.3). Every result is an
 * ESTIMATE and is labelled as such in the app.
 */

export type FareSettings = {
  taxiStartFareAed: number;
  taxiPerKmAed: number;
  taxiWaitPerMinAed: number;
  taxiSalikPerGateAed: number;
  taxiMinFareAed: number;
  taxiLimitOneWayAed: number;
  roadDistanceFactor: number;
};

export type FareBand = "under" | "near" | "over";

export type FareEstimate = {
  roadKm: number;
  fareAed: number;
  band: FareBand;
  roadKmEstimated: boolean;
};

/** Width of the "near the limit" warning band, in AED. */
export const NEAR_LIMIT_BAND_AED = 5;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Straight-line distance between two points on Earth, in km (haversine formula). */
export function straightLineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function fareBand(fareAed: number, limitAed: number): FareBand {
  if (fareAed > limitAed) return "over";
  if (fareAed > limitAed - NEAR_LIMIT_BAND_AED) return "near";
  return "under";
}

export function estimateTaxiFare(
  input: { roadKm?: number; straightLineKm?: number; waitMinutes?: number; salikGates?: number },
  s: FareSettings
): FareEstimate {
  let roadKm: number;
  let roadKmEstimated = false;
  if (input.roadKm != null) {
    roadKm = input.roadKm;
  } else if (input.straightLineKm != null) {
    roadKm = input.straightLineKm * s.roadDistanceFactor;
    roadKmEstimated = true;
  } else {
    throw new Error("estimateTaxiFare needs roadKm or straightLineKm");
  }
  if (roadKm < 0) throw new Error("Distance cannot be negative");
  const metered =
    s.taxiStartFareAed +
    s.taxiPerKmAed * roadKm +
    s.taxiWaitPerMinAed * (input.waitMinutes ?? 0) +
    s.taxiSalikPerGateAed * (input.salikGates ?? 0);
  const fareAed = round2(Math.max(s.taxiMinFareAed, metered));
  return { roadKm: round2(roadKm), fareAed, band: fareBand(fareAed, s.taxiLimitOneWayAed), roadKmEstimated };
}

/** Longest road distance (km) that stays within a fare limit, for given waiting/Salik. */
export function maxRoadKmForFare(
  limitAed: number,
  s: FareSettings,
  opts: { waitMinutes?: number; salikGates?: number } = {}
) {
  const fixed =
    s.taxiStartFareAed + s.taxiWaitPerMinAed * (opts.waitMinutes ?? 0) + s.taxiSalikPerGateAed * (opts.salikGates ?? 0);
  return Math.max(0, (limitAed - fixed) / s.taxiPerKmAed);
}
