"""Rebuild the hand-edited Burlington place list from Overture Maps.

Needs pyarrow and shapely, plus place.parquet saved from an Overture release
with a bounding box around Burlington.

    python scripts/build_burlington.py <folder holding place.parquet>

Places are under CDLA Permissive 2.0. Foursquare records would add Apache 2.0.
"""
import json
import pathlib
import sys

import pyarrow.parquet as pq
import shapely

FOLDER = pathlib.Path(sys.argv[1])
ROOT = pathlib.Path(__file__).resolve().parent.parent

# Chosen by hand from local guides. Open data often misses closures, so check
# local news before adding a place. The last value picks the Overture record.
CHOSEN = [
    ("american-flatbread", "American Flatbread", "Restaurant", "food", "a5195cc4"),
    ("august-first", "August First", "Bakery and cafe", "cafe", "2cd742dd"),
    ("battery-park", "Battery Park", "Park", "park", "cde61564"),
    ("bca-center", "BCA Center", "Art gallery", "arts", "878f9f3d"),
    ("ben-and-jerrys", "Ben & Jerry’s", "Ice cream shop", "food", "1f4312df"),
    ("burlington-beer", "Burlington Beer Company", "Brewery and restaurant", "food", "b242dded"),
    ("cafe-dim-sum", "Café Dim Sum", "Restaurant", "food", "58a7df52"),
    ("church-street", "Church Street Marketplace", "Outdoor shopping street", "shop", "fe25964f"),
    ("city-hall-park", "City Hall Park", "Park", "park", "50836ff6"),
    ("city-market", "City Market (Downtown)", "Grocery store", "shop", "54d65e5a"),
    ("common-deer", "Common Deer", "Gift shop", "shop", "6b585b8d"),
    ("echo", "ECHO, Leahy Center for Lake Champlain", "Science museum and aquarium", "arts", "d861bb8b"),
    ("farmhouse", "The Farmhouse Tap & Grill", "Restaurant", "food", "a026791c"),
    ("fleming-museum", "Fleming Museum of Art", "Museum", "arts", "a3b1a925"),
    ("fletcher-free-library", "Fletcher Free Library", "Library", "library", "aa6d7a39"),
    ("flynn", "The Flynn", "Theater", "arts", "9a81a9fd"),
    ("foam-brewers", "Foam Brewers", "Brewery", "food", "21d974a9"),
    ("frog-hollow", "Frog Hollow Vermont Craft Gallery", "Craft gallery", "arts", "43912da6"),
    ("hen-of-the-wood", "Hen of the Wood", "Restaurant", "food", "b1e7e650"),
    ("honey-road", "Honey Road", "Restaurant", "food", "ef89c352"),
    ("lake-champlain-chocolates", "Lake Champlain Chocolates (Pine Street)", "Chocolate shop and cafe", "cafe", "5f38f465"),
    ("leddy-park", "Leddy Park", "Park", "park", "7117bc19"),
    ("muddy-waters", "Muddy Waters", "Coffee shop", "cafe", "c378c0c4"),
    ("north-beach", "North Beach", "Beach", "park", "a9ec136e"),
    ("oakledge-park", "Oakledge Park", "Park", "park", "59d175c4"),
    ("outdoor-gear-exchange", "Outdoor Gear Exchange", "Outdoor store", "shop", "28dd3be2"),
    ("pho-hong", "Pho Hong", "Restaurant", "food", "a480ce57"),
    ("phoenix-books", "Phoenix Books", "Bookstore", "shop", "2507db5a"),
    ("pizzeria-verita", "Pizzeria Verità", "Restaurant", "food", "0e57afe0"),
    ("union-station", "Burlington Union Station", "Train station", "transit", "dd5687b4"),
    ("vermont-comedy-club", "Vermont Comedy Club", "Comedy club", "arts", "f1ba9ccb"),
    ("waterfront-park", "Waterfront Park", "Park", "park", "b822a191"),
    ("zero-gravity", "Zero Gravity Beer Hall", "Brewery and restaurant", "food", "62fc8b30"),
]

# Corrections to the open data, checked against the map by hand.
FIXES = {
    "church-street": {"address": "Church Street, from Pearl Street to Main Street", "lon": -73.21264, "lat": 44.4782},
    "city-hall-park": {"address": "St. Paul Street at College Street"},
    "north-beach": {"address": "60 Institute Rd", "lon": -73.24093, "lat": 44.49318},
}


def rows(name):
    return pq.read_table(FOLDER / f"{name}.parquet").to_pylist()


def build_places():
    records = rows("place")
    places = []
    for slug, name, kind, icon, prefix in CHOSEN:
        found = [r for r in records if r["id"].startswith(prefix)]
        if len(found) != 1:
            sys.exit(f"{slug}: {len(found)} records start with {prefix}")
        record = found[0]
        point = shapely.from_wkb(record["geometry"])
        address = ((record["addresses"] or [{}])[0].get("freeform") or "").strip()
        places.append({
            "id": slug, "name": name, "type": kind, "icon": icon, "address": address,
            "lon": round(point.x, 5), "lat": round(point.y, 5), "overtureId": record["id"],
            "source": record["sources"][0]["dataset"], **FIXES.get(slug, {}),
        })
    return places


places = build_places()
(ROOT / "src/data/burlington.json").write_text(json.dumps(places, ensure_ascii=False, indent=2) + "\n")
print(len(places), "places")
