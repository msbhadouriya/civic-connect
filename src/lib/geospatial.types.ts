// Application interchange types for validated WGS 84 GeoJSON.
// The generated database types deliberately keep raw PostGIS fields unknown.
export type Wgs84Position = readonly [longitude: number, latitude: number];

export interface Wgs84Point {
  readonly type: "Point";
  readonly coordinates: Wgs84Position;
}

export interface Wgs84MultiPolygon {
  readonly type: "MultiPolygon";
  readonly coordinates: readonly (readonly (readonly Wgs84Position[])[])[];
}
