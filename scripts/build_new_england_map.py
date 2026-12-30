"""Rebuild the background map of New England as one PMTiles file.

Needs pyarrow, shapely and tippecanoe (https://github.com/felt/tippecanoe),
plus these files saved from an Overture release with a bounding box around New
England: segment, water, land_use, and division (for town names).

    python scripts/build_new_england_map.py <folder with the .parquet files> <map.geojsonl>
    tippecanoe -o new-england.pmtiles -l map -Z4 -z14 -P --coalesce --reorder \\
        --drop-smallest-as-needed --simplification=4 --no-tile-stats <map.geojsonl>

    split -b 40000000 -d -a 1 new-england.pmtiles ""

The pieces (0, 1, 2, 3) go in a new folder of the "map" storage bucket, and
src/components/mapFile.ts names that folder. Zoom 14 holds every detail, and the app enlarges it from there. The map comes
from OpenStreetMap and is under the Open Database License.
"""
import json
import pathlib
import sys

import pyarrow.parquet as pq
import shapely
from shapely.geometry import box

FOLDER, OUT = pathlib.Path(sys.argv[1]), sys.argv[2]
AREA = box(-73.8, 40.9, -66.85, 47.55)

# Kind of line, and the first zoom it shows at.
ROADS = {
    "motorway": ("major", 5), "trunk": ("major", 6), "primary": ("major", 8), "secondary": ("main", 10), "tertiary": ("main", 11),
    "residential": ("street", 12), "unclassified": ("street", 12), "living_street": ("street", 12), "pedestrian": ("walk", 13),
    "cycleway": ("path", 13), "path": ("path", 13),
}
GREEN = {("park", "park"), ("protected", "nature_reserve"), ("cemetery", "cemetery"), ("recreation", "recreation_ground")}
WATER = {"lake", "river", "pond", "water", "oxbow", "reservoir", "ocean", "lagoon", "tidal_channel", "canal"}


def rows(name, columns):
    for batch in pq.ParquetFile(FOLDER / f"{name}.parquet").iter_batches(100_000, columns=columns):
        frame = batch.to_pydict()
        shapes = shapely.from_wkb(frame.pop("geometry"))
        yield from zip(shapes, (dict(zip(frame, values)) for values in zip(*frame.values())))


def label(row):
    return (row["names"] or {}).get("primary")


def first_zoom(shape, zooms):
    """Big shapes show from farther out. The sizes are in square degrees."""
    return next((zoom for size, zoom in zooms if shape.area > size), zooms[-1][1])


with open(OUT, "w", encoding="utf-8") as out:
    def add(shape, kind, name, zoom, **more):
        properties = {"kind": kind, **({"name": name} if name else {}), **more}
        text = shapely.to_geojson(shape)
        out.write(f'{{"type":"Feature","tippecanoe":{{"minzoom":{zoom}}},"properties":{json.dumps(properties, ensure_ascii=False)},"geometry":{text}}}\n')

    def area(shape, kind, name, zooms):
        if not shape.is_valid:
            shape = shapely.make_valid(shape)
        shape = shape.intersection(AREA)
        if shape.is_empty or shape.area == 0:
            return
        zoom = first_zoom(shape, zooms)
        add(shape, kind, None, zoom)
        if name:
            add(shape.representative_point(), f"{kind}-name", name, min(zoom + 3, 14))

    for shape, row in rows("water", ["geometry", "names", "subtype", "class"]):
        if row["class"] in WATER and shape.geom_type in ("Polygon", "MultiPolygon"):
            area(shape, "water", None if row["class"] == "ocean" else label(row), [(1e-3, 4), (1e-4, 7), (1e-5, 9), (1e-6, 11), (0, 13)])
    for shape, row in rows("land_use", ["geometry", "names", "subtype", "class"]):
        if (row["subtype"], row["class"]) in GREEN and shape.geom_type in ("Polygon", "MultiPolygon"):
            area(shape, "green", label(row), [(1e-3, 7), (1e-4, 9), (1e-5, 11), (0, 13)])
    for shape, row in rows("segment", ["geometry", "names", "subtype", "class", "sources"]):
        if any(source["dataset"] != "OpenStreetMap" for source in row["sources"]):
            continue
        kind, zoom = ("rail", 11) if row["subtype"] == "rail" else ROADS.get(row["class"], (None, 0))
        if kind:
            add(shape, kind, label(row), zoom)
    for shape, row in rows("division", ["geometry", "names", "subtype", "population"]):
        if row["subtype"] == "locality" and label(row):
            people = row["population"] or 0
            zoom = 4 if people > 150_000 else 5 if people > 50_000 else 7 if people > 15_000 else 8 if people > 3_000 else 10
            add(shape, "town", label(row), zoom, rank=-people)
