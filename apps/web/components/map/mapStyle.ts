import type { StyleSpecification } from "maplibre-gl";

// Warm poster basemap over the Protomaps v4 schema in public/tiles/bangkok.pmtiles.
// Cream ground, sky-blue water, warm roads. No text labels, so no glyph server is needed.
const C = {
  ground: "#efe5d1",
  earth: "#f4ecdc",
  park: "#e7dcc5",
  civic: "#efe4d0",
  water: "#9fc6ea",
  building: "#e6dbc6",
  minor: "#fffaf0",
  minorCasing: "#dfd3bd",
  major: "#f3c69c",
  majorCasing: "#d9a77c",
  highway: "#e48d5f",
  highwayCasing: "#b9613a",
  rail: "#a69e90",
};

const PARK_KINDS = [
  "park",
  "forest",
  "wood",
  "grass",
  "golf_course",
  "nature_reserve",
  "garden",
  "playground",
  "cemetery",
  "farmland",
  "meadow",
  "scrub",
  "village_green",
  "recreation_ground",
  "grassland",
];

const CIVIC_KINDS = ["hospital", "school", "university", "college", "industrial", "military", "aerodrome"];

export const MAP_ATTRIBUTION = "© OpenStreetMap contributors · Protomaps";

export function tilesUrl(origin: string): string {
  return `pmtiles://${origin}/tiles/bangkok.pmtiles`;
}

export function buildBangkokStyle(sourceUrl: string): StyleSpecification {
  const roadKind = (kinds: string[]) => ["in", ["get", "kind"], ["literal", kinds]] as unknown as never;
  return {
    version: 8,
    sources: {
      bkk: { type: "vector", url: sourceUrl, attribution: MAP_ATTRIBUTION },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": C.ground } },
      { id: "earth", type: "fill", source: "bkk", "source-layer": "earth", paint: { "fill-color": C.earth } },
      {
        id: "landuse-park",
        type: "fill",
        source: "bkk",
        "source-layer": "landuse",
        filter: roadKind(PARK_KINDS),
        paint: { "fill-color": C.park },
      },
      {
        id: "landuse-civic",
        type: "fill",
        source: "bkk",
        "source-layer": "landuse",
        filter: roadKind(CIVIC_KINDS),
        paint: { "fill-color": C.civic },
      },
      {
        id: "water",
        type: "fill",
        source: "bkk",
        "source-layer": "water",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": C.water },
      },
      {
        id: "water-line",
        type: "line",
        source: "bkk",
        "source-layer": "water",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": C.water,
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 9, 0.5, 13, 1.6, 16, 4, 18, 8],
        },
      },
      {
        id: "buildings",
        type: "fill",
        source: "bkk",
        "source-layer": "buildings",
        minzoom: 14,
        paint: { "fill-color": C.building, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 0.85] },
      },
      {
        id: "rail",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["rail"]),
        minzoom: 11,
        paint: { "line-color": C.rail, "line-width": 1.2, "line-dasharray": [3, 2] },
      },
      {
        id: "roads-minor-casing",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["minor_road", "other"]),
        minzoom: 13,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.minorCasing,
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 13, 1.2, 16, 6, 18, 16],
        },
      },
      {
        id: "roads-minor",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["minor_road", "other"]),
        minzoom: 12,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.minor,
          "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 0.5, 16, 4.5, 18, 13],
        },
      },
      {
        id: "roads-major-casing",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["major_road"]),
        minzoom: 11,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.majorCasing,
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 11, 1.4, 14, 4.5, 18, 22],
        },
      },
      {
        id: "roads-major",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["major_road"]),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.major,
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 0.5, 11, 1.1, 14, 3.4, 18, 19],
        },
      },
      {
        id: "roads-highway-casing",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["highway"]),
        minzoom: 10,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.highwayCasing,
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 10, 1.8, 14, 6, 18, 26],
        },
      },
      {
        id: "roads-highway",
        type: "line",
        source: "bkk",
        "source-layer": "roads",
        filter: roadKind(["highway"]),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": C.highway,
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 7, 0.6, 10, 1.2, 14, 4.4, 18, 22],
        },
      },
    ],
  };
}
