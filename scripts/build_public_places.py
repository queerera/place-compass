"""Rebuild the list of places from public maps that nobody has checked here yet.

Needs osmium, pyarrow, shapely, and two files made beforehand:

  place.parquet   the Overture Maps "place" records around Burlington
  poi.geojsonseq  the OpenStreetMap places around Burlington, made from
                  https://download.geofabrik.de/north-america/us/vermont-latest.osm.pbf with osmium-tool:

    osmium extract -b -73.37,44.435,-73.165,44.548 -s smart -o area.osm.pbf vermont-latest.osm.pbf
    osmium tags-filter -o poi.osm.pbf area.osm.pbf nwr/amenity nwr/shop nwr/tourism nwr/leisure \\
        nwr/office nwr/healthcare nwr/craft nwr/historic nwr/railway=station nwr/aeroway=aerodrome,terminal
    osmium export poi.osm.pbf -f geojsonseq -x print_record_separator=false -a type,id -o poi.geojsonseq

    python scripts/build_public_places.py <folder holding both files>

The file of 2026-12-30 was made from the OpenStreetMap planet of 2026-12-21
instead, without the few places drawn as relations.

All of New England, for the database, needs the same two files for the six
states and division_area.parquet (the Overture Maps town and state areas):

    python scripts/build_public_places.py <folder> places.csv

The CSV also has a row for each place in burlington.json, under its Overture id.

The two sources are matched against each other, so the result is a database
derived from OpenStreetMap and carries its license, the ODbL. Keep it out of
burlington.json, and never copy names, addresses or locations from it into
Queer Era. Only facts about the place that the owner or visitors would want
public are kept: no phone numbers, emails or opening hours.
"""
import collections
import csv
import difflib
import json
import math
import pathlib
import re
import sys
import unicodedata

import pyarrow.parquet as pq
import shapely
from shapely.geometry import shape

FOLDER = pathlib.Path(sys.argv[1])
ROOT = pathlib.Path(__file__).resolve().parent.parent
WEST, SOUTH, EAST, NORTH = -73.37, 44.435, -73.165, 44.548

# ---- What kinds of places to show, and the pin each one gets ----
# People's homes, contractors, agents and online businesses are left out: they
# are not places a visitor walks into, and many are someone's home address.

OVERTURE_GROUPS = {
    "food_and_drink": "food", "shopping": "shop", "arts_and_entertainment": "arts",
    "cultural_and_historic": "arts", "sports_and_recreation": "park", "lodging": "community",
    "community_and_government": "community", "education": "library",
}
OVERTURE_KINDS = {
    "coffee_shop": "cafe", "cafe": "cafe", "smoothie_juice_bar": "cafe", "non_alcoholic_beverage_venue": "cafe",
    "library": "library", "christian_place_of_worship": "community", "jewish_place_of_worship": "community",
    "muslim_place_of_worship": "community", "hindu_place_of_worship": "community", "religious_organization": "community",
    "gym": "community", "fitness_studio": "community", "sport_or_fitness_facility": "community",
    "music_venue": "arts", "movie_theater": "arts", "theatre_venue": "arts", "museum": "arts",
    "bank_or_credit_union": "shop", "laundry_service": "shop", "personal_or_beauty_service": "shop",
    "gas_station": "shop", "fueling_station": "shop", "animal_or_pet_service": "shop", "printing_service": "shop",
    "pharmacy_and_drug_store": "clinic", "hospital": "clinic", "dental_clinic": "clinic",
    "primary_care_or_general_clinic": "clinic", "urgent_care_clinic": "clinic", "pediatric_clinic": "clinic",
    "vision_or_eye_care_clinic": "clinic", "outpatient_care_facility": "clinic", "emergency_department": "clinic",
    "emergency_or_urgent_care_facility": "clinic", "park": "park", "beach": "park", "marina": "park",
    "event_venue": "community", "event_or_party_service": None, "train_station": "transit",
    "public_transit_facility_or_service": "transit", "air_transport_facility_or_service": "transit",
    "travel_and_transportation": None, "food_service": None, "food_truck_stand": "food",
    "sport_league": None, "sport_team": None, "political_organization": None, "labor_union": None,
    "campus_building": "library", "atm": None, "jail_or_prison": None, "educational_service": None,
    "tutoring_service": None, "historic_site": None, "monument": None, "sculpture_statue": None, "private_lodging": None,
    "government_department": None, "public_utility": None, "senior_living_facility": None, "civic_organization": None,
    "social_or_community_service": "community", "specialty_school": "library", "shopping": None,
    "electric_utility_provider": None, "water_utility_provider": None, "telecommunications_service": None,
}
KIND_NAMES = {
    "fashion_and_apparel_store": "Clothing or accessories store", "food_and_beverage_store": "Food or drink store",
    "hardware_home_and_garden_store": "Hardware or home store", "flowers_and_gifts_store": "Flower or gift store",
    "second_hand_store": "Second-hand store", "books_music_and_video_store": "Book or music store",
    "animal_or_pet_service": "Pet service", "arts_crafts_and_hobby_store": "Craft or hobby store",
    "vision_or_eye_care_clinic": "Eye clinic", "outpatient_care_facility": "Clinic", "fitness_studio": "Fitness studio",
    "public_transit_facility_or_service": "Public transit", "air_transport_facility_or_service": "Airport or flight service",
    "casual_eatery": "Casual restaurant", "christian_place_of_worship": "Church", "jewish_place_of_worship": "Synagogue",
    "muslim_place_of_worship": "Mosque", "hindu_place_of_worship": "Hindu temple", "college_university": "College or university",
    "bank_or_credit_union": "Bank or credit union", "personal_or_beauty_service": "Hair or beauty",
    "social_or_community_service": "Community service", "theatre_venue": "Theater", "theatre": "Theater",
    "pharmacy_and_drug_store": "Pharmacy", "stadium_arena": "Stadium or arena", "place_of_learning": "School",
    "fueling_station": "Gas station", "fuel": "Gas station", "pub": "Pub", "toilets": "Public restroom",
    "place_of_worship": "Place of worship", "doctors": "Doctor’s office", "townhall": "Town hall",
    "arts_centre": "Arts center", "community_centre": "Community center", "sports_centre": "Sports center",
    "fitness_centre": "Gym", "social_centre": "Social center", "social_facility": "Community service",
    "aerodrome": "Airport", "terminal": "Airport terminal", "station": "Train station", "bus_station": "Bus station",
    "ferry_terminal": "Ferry terminal", "supermarket": "Grocery store", "convenience": "Convenience store",
    "clothes": "Clothing store", "alcohol": "Wine or liquor store", "books": "Bookstore", "hairdresser": "Hair salon",
    "beauty": "Beauty salon", "doityourself": "Hardware store", "hardware": "Hardware store", "car_repair": "Car repair",
    "car": "Car dealer", "bicycle": "Bike shop", "pet": "Pet store", "gift": "Gift shop", "jewelry": "Jewelry store",
    "shoes": "Shoe store", "furniture": "Furniture store", "florist": "Florist", "optician": "Eyeglasses store",
    "variety_store": "Variety store", "department_store": "Department store", "mobile_phone": "Phone store",
    "electronics": "Electronics store", "sports": "Sports store", "outdoor": "Outdoor store", "cannabis": "Cannabis store",
    "tattoo": "Tattoo studio", "massage": "Massage", "mall": "Shopping mall", "laundry": "Laundry", "yes": None,
    "ice_cream": "Ice cream shop", "fast_food": "Fast food", "pitch": "Sports field", "guest_house": "Guest house",
    "nature_reserve": "Nature reserve", "dog_park": "Dog park", "golf_course": "Golf course", "ice_rink": "Ice rink",
    "swimming_pool": "Swimming pool", "swimming_area": "Swimming area", "track": "Running track",
    "childcare": "Childcare", "kindergarten": "Preschool", "coworking_space": "Coworking space",
    "marketplace": "Market", "courthouse": "Courthouse", "cinema": "Movie theater", "nightclub": "Nightclub",
}

# OpenStreetMap: which values of each tag to show, and their pins.
OSM = {
    "amenity": {
        "cafe": "cafe", "restaurant": "food", "fast_food": "food", "bar": "food", "pub": "food", "ice_cream": "food",
        "biergarten": "food", "food_court": "food", "library": "library", "school": "library", "college": "library",
        "university": "library", "kindergarten": "library", "music_school": "library", "language_school": "library",
        "theatre": "arts", "cinema": "arts", "arts_centre": "arts", "nightclub": "arts", "music_venue": "arts",
        "clinic": "clinic", "doctors": "clinic", "dentist": "clinic", "hospital": "clinic", "pharmacy": "clinic",
        "veterinary": "clinic", "bus_station": "transit", "ferry_terminal": "transit",
        "bank": "shop", "fuel": "shop", "marketplace": "shop", "car_rental": "shop", "post_office": "community",
        "place_of_worship": "community", "community_centre": "community", "social_centre": "community",
        "social_facility": "community", "townhall": "community", "courthouse": "community", "police": "community",
        "fire_station": "community", "childcare": "community", "toilets": "community", "events_venue": "community",
        "conference_centre": "community", "coworking_space": "community", "studio": "arts", "public_building": "community",
    },
    "shop": collections.defaultdict(lambda: "shop", vacant=None, bakery="cafe", coffee="cafe", tea="cafe"),
    "tourism": {
        "museum": "arts", "gallery": "arts", "aquarium": "arts", "attraction": "arts", "zoo": "park", "picnic_site": "park",
        "camp_site": "park", "hotel": "community", "motel": "community", "hostel": "community", "guest_house": "community",
        "information": None, "viewpoint": "park",
    },
    "leisure": {
        "park": "park", "playground": "park", "garden": "park", "nature_reserve": "park", "dog_park": "park",
        "golf_course": "park", "marina": "park", "ice_rink": "park", "stadium": "park", "swimming_area": "park",
        "beach_resort": "park", "miniature_golf": "park", "sports_centre": "community", "fitness_centre": "community",
        "bowling_alley": "community", "dance": "arts", "swimming_pool": "park", "pitch": "park", "track": "park",
        "amusement_arcade": "arts", "escape_game": "arts", "sauna": "community",
    },
    "healthcare": collections.defaultdict(lambda: "clinic"),
    "craft": {"brewery": "food", "winery": "food", "distillery": "food", "cidery": "food", "pottery": "arts"},
    "historic": {"fort": "arts", "lighthouse": "arts", "house": "arts"},
    "office": {"government": "community", "coworking": "community", "visa": "community"},
    "railway": {"station": "transit"},
    "aeroway": {"aerodrome": "transit"},
}
UNNAMED = {"toilets": "Public restroom", "playground": "Playground"}
NUMBERED = {"attraction", "camp_site", "pitch", "picnic_site", "garden"}
TRADES = re.compile(r"\b(paint(ing|ers?)|plumbing|roofing|construction|landscap\w*|contract\w*|remodel\w*|renovations?|electrical|masonry|excavat\w*|carpentry|builders|handyman)\b", re.I)
PRIVATE = {"no", "private", "residents", "customers_only"}
STAFF = re.compile(r"\b(m\.?d|d\.?o|d\.?d\.?s|d\.?m\.?d|a\.?p\.?r\.?n|r\.?n|pa-?c?|ph\.?d|lcmhc|licsw|lmt|l\.?ac|psy\.?d|n\.?d|d\.?c)\b\.?\s*(-.*)?$", re.I)

# The locations of some shelters are kept private on purpose.
CONFIDENTIAL = re.compile(r"domestic (violence|abuse)|safe ?house|women'?s shelter|steps to end|abuse|sexual (violence|assault)", re.I)


# Other names of the places in burlington.json.
ALIASES = {
    "echo": ["ECHO Lake Aquarium & Science Center", "ECHO Leahy Center for Lake Champlain"],
    "lake-champlain-chocolates": ["Lake Champlain Chocolates Factory Store"],
    "union-station": ["The Train Station at Main Street Landing", "Amtrak Burlington Station- BTN"],
    "waterfront-park": ["Burlington Waterfront"],
    "zero-gravity": ["Zero Gravity Craft Brewery"],
}
FAITHS = {"christian": "Church", "jewish": "Synagogue", "muslim": "Mosque", "hindu": "Hindu temple", "buddhist": "Buddhist temple"}


def tidy(text):
    return re.sub(r"\s+", " ", text or "").strip()


def town_name(text):
    text = tidy(text)
    return text.title() if text.isupper() or text.islower() else text


def name_of(kind):
    if kind in KIND_NAMES:
        return KIND_NAMES[kind]
    words = kind.split(";")[0].replace("_", " ").strip()
    return words[:1].upper() + words[1:]


GENERIC = {"the", "of", "at", "and", "inc", "llc", "llp", "vt", "vermont", "burlington", "south", "winooski", "colchester", "co", "restaurant", "cafe", "company"}


def key(name):
    """The words of a name that tell it apart, for comparing two records."""
    plain = unicodedata.normalize("NFD", name.lower().replace("&", " and "))
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    words = re.findall(r"[a-z0-9]+", re.sub(r"['’‘.]", "", plain))
    return [w for w in words if w not in GENERIC] or words or [name.lower()]  # Names in other scripts stay whole.


def meters(a, b):
    return math.hypot((a["lon"] - b["lon"]) * 111320 * math.cos(math.radians(a["lat"])), (a["lat"] - b["lat"]) * 111200)


def alike(a, b):
    """Whether two records this close together (120 m) are one place under slightly different names."""
    far = meters(a, b)
    if far > 120:
        return False
    x, y = a["key"], b["key"]
    short, long = sorted((x, y), key=len)
    if set(short) <= set(long) and (len(short) > 1 or len(short[0]) > 4 and far < 60):
        return True
    one, two = " ".join(x), " ".join(y)
    # Cheap checks first: a big area has millions of pairs.
    if 2 * min(len(one), len(two)) <= 0.86 * (len(one) + len(two)):
        return False
    match = difflib.SequenceMatcher(None, one, two)
    return match.quick_ratio() > 0.86 and match.ratio() > 0.86


class Known:
    """The places kept so far, found by name or by nearness."""

    def __init__(self):
        self.names = collections.defaultdict(list)
        self.cells = collections.defaultdict(list)

    @staticmethod
    def cell(place):
        return int(place["lon"] / 0.0018), int(place["lat"] / 0.0011)

    def add(self, place):
        self.names[tuple(place["key"])].append(place)
        self.cells[self.cell(place)].append(place)

    def twin(self, place):
        if place["unnamed"]:
            return next((o for o in self.names[tuple(place["key"])] if o["name"] == place["name"] and meters(o, place) < 15), None)
        found = next((o for o in self.names[tuple(place["key"])] if not o.get("unnamed") and meters(o, place) <= 250), None)
        if found:
            return found
        x, y = self.cell(place)
        return next((o for i in (-1, 0, 1) for j in (-1, 0, 1) for o in self.cells.get((x + i, y + j), ()) if not o.get("unnamed") and alike(o, place)), None)


class Divisions:
    """Which town and state a spot is in."""

    def __init__(self):
        rows = [r for r in pq.read_table(FOLDER / "division_area.parquet").to_pylist() if r["subtype"] in ("locality", "region")]
        # Land before coastal waters, then the smallest area.
        shapes = [(r, shapely.from_wkb(r["geometry"])) for r in rows]
        shapes.sort(key=lambda pair: (pair[0]["class"] != "land", pair[1].area))
        self.rows = [r for r, _ in shapes]
        self.tree = shapely.STRtree([s for _, s in shapes])

    def fill(self, places):
        """Set the state, and the town where the record has no usable one. Places outside the six states are dropped."""
        hits = collections.defaultdict(list)
        for place, area in self.tree.query(shapely.points([(p["lon"], p["lat"]) for p in places]), predicate="intersects").T:
            hits[int(place)].append(int(area))
        for index, place in enumerate(places):
            areas = [self.rows[a] for a in sorted(hits[index])]
            state = next((a["region"][3:] for a in areas if a["subtype"] == "region"), None)
            if not state:
                continue
            place["state"] = state
            place["area"] = next((a["names"]["primary"] for a in areas if a["subtype"] == "locality"), "")
        # Keep village names people use, such as Hyannis. A rare name is usually a typo, so the town's own name is used.
        common = collections.Counter((p["town"], p.get("state")) for p in places)
        for place in places:
            if "state" in place:
                if place["area"] and (not place["town"] or common[place["town"], place["state"]] < 10):
                    place["town"] = place["area"]
                yield place


def inside(lon, lat):
    return WEST < lon < EAST and SOUTH < lat < NORTH


def from_openstreetmap():
    for line in open(FOLDER / "poi.geojsonseq", encoding="utf-8"):
        feature = json.loads(line)
        tags = feature["properties"]
        found = next(((k, tags[k], OSM[k][tags[k]]) for k in OSM if k in tags and (tags[k] in OSM[k] or isinstance(OSM[k], collections.defaultdict)) and OSM[k][tags[k]]), None)
        if not found or tags.get("access") in PRIVATE:
            continue
        _, kind, icon = found
        name = tidy(tags.get("name")) or UNNAMED.get(kind)
        # Single campsites and stops on a trail are often just numbers or letters.
        if kind in NUMBERED and re.fullmatch(r"\W*[A-Za-z]{0,2}\W*\d*\W*[A-Za-z]?", name or ""):
            continue
        if not name or CONFIDENTIAL.search(name) or "shelter" in tags.get("social_facility", ""):
            continue
        spot = shape(feature["geometry"]).representative_point()
        street = tidy(f'{tags.get("addr:housenumber", "")} {tags.get("addr:street", "")}') if tags.get("addr:street") else ""
        yield {
            # A shape has the type and number of the way or relation it was drawn from.
            "id": f'osm-{tags["@type"][0]}{tags["@id"]}', "name": name, "type": FAITHS.get(tags.get("religion")) if kind == "place_of_worship" and tags.get("religion") in FAITHS else name_of(kind) or "Store", "icon": icon,
            "address": street, "town": town_name(tags.get("addr:city")),
            "lon": round(spot.x, 5), "lat": round(spot.y, 5), "unnamed": "name" not in tags,
        }


def from_overture():
    records = pq.read_table(FOLDER / "place.parquet").to_pylist()
    for row in sorted(records, key=lambda r: -r["confidence"]):
        kind = row["basic_category"]
        group = ((row["taxonomy"] or {}).get("hierarchy") or [None])[0]
        icon = OVERTURE_KINDS[kind] if kind in OVERTURE_KINDS else OVERTURE_GROUPS.get(group)
        name = tidy((row["names"] or {}).get("primary"))
        # BrightQuery lists company registrations, often at someone's home.
        if not icon or not name or row["operating_status"] == "permanently_closed" or row["confidence"] < 0.6:
            continue
        if row["sources"][0]["dataset"] == "BrightQuery" or (icon == "clinic" and STAFF.search(name)):
            continue
        if kind == "hardware_home_and_garden_store" and TRADES.search(name):
            continue
        if CONFIDENTIAL.search(name) or "shelter" in str(row["taxonomy"]):
            continue
        address = (row["addresses"] or [{}])[0]
        street = tidy(address.get("freeform"))
        point = shapely.from_wkb(row["geometry"])
        yield {
            "id": f'ov-{row["id"]}', "name": name, "type": name_of(kind or group), "icon": icon,
            "address": street, "town": town_name(address.get("locality")),
            "lon": round(point.x, 5), "lat": round(point.y, 5), "unnamed": False,
        }


def chosen_places():
    return json.loads((ROOT / "src/data/burlington.json").read_text())


def combine(places, known):
    """Drop places already known, filling in an address the kept record lacks."""
    counts = collections.Counter()
    kept = []
    for place in places:
        place["key"] = key(place["name"])
        twin = known.twin(place)
        if twin:
            counts["repeats left out"] += 1
            if not twin["address"]:
                twin["address"], twin["town"] = place["address"], twin.get("town") or place["town"]
            continue
        counts[place["id"].split("-")[0]] += 1
        known.add(place)
        kept.append(place)
    print(len(kept), "places", dict(counts))
    return kept


def main():
    known = Known()
    chosen = chosen_places()
    for place in chosen:
        # The names in burlington.json were edited, so drop notes in parentheses before comparing.
        for name in [re.sub(r"\(.*?\)", "", place["name"]), *ALIASES.get(place["id"], [])]:
            known.add({**place, "key": key(name)})
    starters = [{**p, "id": f'ov-{p["overtureId"]}', "town": "Burlington", "state": "VT"} for p in chosen]
    # OpenStreetMap shapes can be exported twice, as a line and as an area. The area comes last.
    skip = {f'ov-{p["overtureId"]}' for p in chosen}
    places = [p for p in [*{p["id"]: p for p in from_openstreetmap()}.values(), *from_overture()] if p["id"] not in skip]

    if len(sys.argv) > 2:
        kept = combine(list(Divisions().fill(places)), known)
        kept += starters
        with open(sys.argv[2], "w", newline="", encoding="utf-8") as file:
            out = csv.DictWriter(file, ["id", "name", "type", "icon", "address", "town", "state", "lon", "lat", "source"], extrasaction="ignore")
            out.writeheader()
            out.writerows({**p, "source": "OpenStreetMap" if p["id"].startswith("osm-") else "Overture Maps"} for p in kept)
        return

    kept = starters + combine([p for p in places if inside(p["lon"], p["lat"])], known)
    rows = [[p["id"], p["name"], p["type"], p["icon"], ", ".join(filter(None, [p["address"], p["town"]])) if p["address"] else "", p["lon"], p["lat"]] for p in kept]
    text = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).replace("],[", "],\n[")
    (ROOT / "public/data").mkdir(exist_ok=True)
    (ROOT / "public/data/public-places.json").write_text(text + "\n", encoding="utf-8")


main()
