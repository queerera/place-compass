"""Collect what OpenStreetMap says about access at the places on our map.

    pip install osmium
    python scripts/build_openstreetmap_facts.py fetch <places.csv> <work folder> <planet file URL>
    python scripts/build_openstreetmap_facts.py build <places.csv> <work folder>

"fetch" reads the whole planet file from the web in parts, about 45 minutes,
and keeps the tags of places in places.csv (from build_public_places.py). It
can be stopped and started again. "build" turns those tags into the files in
public/openstreetmap, which the app loads by the last two digits of a place's
OpenStreetMap number, and map.json, which lists the places whose wheelchair or
restroom facts the map can show on a pin.

These files are a database derived from OpenStreetMap and carry its license, the
ODbL. Keep them apart from the answers people give here, and out of Queer Era.
Something OpenStreetMap doesn't say is left out. It is never turned into "no".
"""
import csv
import json
import pathlib
import re
import struct
import sys
import time
import urllib.request
from collections import Counter, defaultdict
from multiprocessing import Pool

PART = 32 << 20
MORE = 4 << 20
MARK = b"\x0a\x07OSMData\x18"
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/openstreetmap"


# ---- Reading the planet file in parts ----

def read(url, first, last):
    for wait in range(8):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers={"Range": f"bytes={first}-{last}"}), timeout=90).read()
            if len(data) == last - first + 1:
                return data
        except OSError:
            pass
        time.sleep(1 + 2 * wait)
    raise OSError(f"Could not read bytes {first} to {last}")


def block_end(data, at):
    """Where the block that starts here ends: a length, a small header holding the data size, and the data."""
    header_end = at + 4 + struct.unpack(">I", data[at:at + 4])[0]
    i, size, shift = data.index(b"\x18", at + 13) + 1, 0, 0
    while True:
        size |= (data[i] & 127) << shift
        shift += 7
        i += 1
        if data[i - 1] < 128:
            return header_end + size


def start(url, total, ids, folder):
    global STATE
    head = read(url, 0, 65535)
    STATE = url, total, ids, folder, head[:block_end(head, 0)]


def fetch_part(number):
    import osmium
    url, total, ids, folder, header = STATE
    done = folder / f"{number:05d}.json"
    if done.exists():
        return
    base = number * PART
    limit = min(PART, total - base)
    data = read(url, base, min(base + PART + MORE, total) - 1)

    def reach(end):
        nonlocal data
        while len(data) < end and base + len(data) < total:
            data += read(url, base + len(data), min(base + len(data) + MORE, total) - 1)

    # The first block that starts in this part. Another block, or the end of the file, must follow it.
    at = None if number else len(header)
    look = 0
    while at is None:
        look = data.index(MARK, look) + 1
        begin = look - 5
        if begin >= 0 and struct.unpack(">I", data[begin:begin + 4])[0] < 100:
            end = block_end(data, begin)
            reach(end + 4 + len(MARK))
            if data[end + 4:end + 4 + len(MARK)] == MARK or base + end >= total:
                at = begin
    first = at
    while at < limit:
        reach(at + 100)
        if data[at + 4:at + 4 + len(MARK)] != MARK:
            raise ValueError(f"Part {number} is not cut at a block")
        at = block_end(data, at)
        reach(at)
    rows = []
    if at > first:
        wanted = osmium.filter.KeyFilter("name", "amenity", "leisure", "shop", "tourism")
        for thing in osmium.FileProcessor(osmium.io.FileBuffer(header + data[first:at], "osm.pbf")).with_filter(wanted):
            place = ("n" if thing.is_node() else "w" if thing.is_way() else "r") + str(thing.id)
            if place in ids:
                rows.append([place, thing.timestamp.strftime("%Y-%m-%d"), dict(thing.tags)])
    part = done.with_suffix(".part")
    part.write_text(json.dumps({"start": base + first, "end": base + at, "rows": rows}))
    part.rename(done)


def fetch(places, folder, url):
    folder.mkdir(parents=True, exist_ok=True)
    with open(places, encoding="utf-8") as file:
        ids = {row["id"][4:] for row in csv.DictReader(file) if row["id"].startswith("osm-")}
    total = int(urllib.request.urlopen(urllib.request.Request(url, method="HEAD")).headers["Content-Length"])
    parts = -(-total // PART)
    with Pool(8, start, (url, total, ids, folder)) as pool:
        for count, _ in enumerate(pool.imap_unordered(fetch_part, range(parts)), 1):
            if count % 100 == 0:
                print(count, "of", parts, flush=True)


# ---- From tags to facts ----

YES_NO = {"yes": "yes", "no": "no"}
ACCESS = {**YES_NO, "designated": "yes", "limited": "sometimes"}
PORTABLE = {"chemical", "bucket", "pitlatrine"}


def facts_of(tags):
    """Facts by rubric key. "wheelchair" and "wifi" are not the same as any rubric question, so they keep their own names."""
    restroom = tags.get("amenity") == "toilets"
    found = {}

    def add(key, value):
        if value:
            found[key] = value

    if restroom:
        # Urinals alone don't count as a restroom here, and a portable toilet is not an indoor one.
        if tags.get("toilets:position") != "urinal":
            found["has_restrooms"] = "yes"
        if not PORTABLE & {tags.get("toilets:disposal")} and tags.get("portable") != "yes":
            add("accessible_restroom", ACCESS.get(tags.get("toilets:wheelchair") or tags.get("wheelchair")))
        # On other places, "unisex" is about customers, such as at a hair salon.
        shared = tags.get("unisex") or {"no": "yes", "yes": "no"}.get(tags.get("gender_segregated"))
        add("all_gender_restrooms", YES_NO.get(shared))
    else:
        add("wheelchair", ACCESS.get(tags.get("wheelchair")))
        add("has_restrooms", YES_NO.get(tags.get("toilets")))
        add("accessible_restroom", ACCESS.get(tags.get("toilets:wheelchair")))
        add("all_gender_restrooms", YES_NO.get(tags.get("toilets:unisex")))
    add("baby_changing_station", YES_NO.get(tags.get("changing_table")))
    add("public_showers", {**YES_NO, "hot": "yes", "cold": "yes"}.get(tags.get("shower")))
    add("elevator_access", YES_NO.get(tags.get("elevator")))
    add("auto_power_doors", {"yes": "yes", "button": "yes", "motion": "yes", "no": "no"}.get(tags.get("automatic_door")))
    add("cash_payment", {**YES_NO, "only": "yes"}.get(tags.get("payment:cash")))
    add("smoke_free", {"no": "yes", "yes": "no", "dedicated": "no", "separated": "no", "isolated": "no"}.get(tags.get("smoking")))
    add("pet_friendly", {**YES_NO, "leashed": "yes", "outside": "sometimes"}.get(tags.get("dog")))
    add("free_water", YES_NO.get(tags.get("drinking_water")))
    add("assisted_listening", YES_NO.get(tags.get("hearing_loop")))
    add("wifi", {"wlan": "yes", "no": "no"}.get(tags.get("internet_access")))
    return found


def note_of(tags):
    """What mappers wrote about wheelchair access, unless it holds a link, an address or a phone number."""
    text = re.sub(r"\s+", " ", tags.get("wheelchair:description:en") or tags.get("wheelchair:description") or "").strip()
    return "" if " " not in text or len(text) > 240 or re.search(r"https?:|www\.|@|\d{3}\D?\d{4}", text) else text


def pin_of(facts):
    """What a pin can show: wheelchair access, then a restroom, an accessible one and an all-gender one as 1 or 0."""
    accessible, shared = (facts.get(key) == "yes" for key in ("accessible_restroom", "all_gender_restrooms"))
    restroom = facts.get("has_restrooms") == "yes" or accessible or shared
    return [facts.get("wheelchair", ""), int(restroom), int(accessible), int(shared)] if restroom or "wheelchair" in facts else None


def build(places, folder):
    with open(places, encoding="utf-8") as file:
        listed = {row["id"][4:]: row for row in csv.DictReader(file) if row["id"].startswith("osm-")}
    parts = [json.loads(path.read_text()) for path in sorted(folder.glob("*.json"))]
    parts = sorted((p for p in parts if p["end"] > p["start"]), key=lambda p: p["start"])
    gaps = [(a["end"], b["start"]) for a, b in zip(parts, parts[1:]) if a["end"] != b["start"]]
    if gaps:
        sys.exit(f"Parts of the planet file are missing: {gaps[:5]}")
    files = defaultdict(dict)
    pins = []
    counts = Counter()
    for place, edited, tags in sorted(row for part in parts for row in part["rows"]):
        facts, note = facts_of(tags), note_of(tags)
        # That a public restroom has a restroom is no news.
        if not note and (not facts or tags.get("amenity") == "toilets" and list(facts) == ["has_restrooms"]):
            continue
        files[place[1:].zfill(2)[-2:]][place] = {"edited": edited, "facts": facts, **({"note": note} if note else {})}
        if pin := pin_of(facts):
            row = listed[place]
            pins.append([place, row["name"], row["type"], row["icon"], row["address"], row["town"], row["state"], float(row["lon"]), float(row["lat"]), *pin])
        counts["places"] += 1
        counts["notes"] += bool(note)
        counts.update(f"{key}={value}" for key, value in facts.items())
    OUT.mkdir(parents=True, exist_ok=True)
    for number in range(100):
        rows = ",\n".join(f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False, separators=(',', ':'))}" for k, v in files[f"{number:02d}"].items())
        (OUT / f"{number:02d}.json").write_text(f"{{{rows}}}\n", encoding="utf-8")
    rows = ",\n".join(json.dumps(pin, ensure_ascii=False, separators=(",", ":")) for pin in pins)
    (OUT / "map.json").write_text(f"[{rows}]\n", encoding="utf-8")
    print(len(pins), "places with a pin of their own")
    for name, count in counts.most_common():
        print(count, name)


if __name__ == "__main__":
    if sys.argv[1] == "fetch":
        fetch(sys.argv[2], pathlib.Path(sys.argv[3]), sys.argv[4])
    else:
        build(sys.argv[2], pathlib.Path(sys.argv[3]))
