import type { GeoCoordinate } from "../weather/kmaGrid";
import type { DestinationCare } from "./recommendation";

export type PlaceSearchProvider = "fixture" | "kakao" | "google" | "openmeteo";

export type PlaceSearchResult = {
  id: string;
  name: string;
  address: string;
  /** Korean administrative prefix from the place provider, without street or parcel details. */
  kmaAdministrativeArea?: string;
  category: DestinationCare["category"];
  countryCode: "KR" | "JP" | "GLOBAL";
  /** Provider country; countryCode is the legacy weather/routing region. */
  countryIsoCode?: string;
  coordinate: GeoCoordinate;
  distanceMeters?: number;
  timezone: string;
  provider: PlaceSearchProvider;
};
