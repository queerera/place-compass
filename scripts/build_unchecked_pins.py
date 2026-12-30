"""Make the pins for answers that come from OpenStreetMap, from the pins in public/pins.

They keep the shape, color and restroom badge of the checked pins, but their
outline is dashed, like the pins of unknown places: nobody here has checked them.

    python scripts/build_unchecked_pins.py
"""
import pathlib
import re

PINS = pathlib.Path(__file__).resolve().parent.parent / "public/pins"


def dashed(svg, shape):
    """The first path is a white halo. The second is the pin itself."""
    paths = list(re.finditer(r"<path [^>]*/>", svg))
    pin = paths[1]
    outline = re.search(r' d="[^"]*"', pin[0])[0]
    if shape == "step-free":
        # Dark all over, so the dashes are white and sit just inside the edge.
        body = re.sub(r'stroke-width="[\d.]+"', 'stroke-width="6"', pin[0])
        ring = f'<path{outline} fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-dasharray="4.5 3.5" stroke-linejoin="round"/>'
        halo = paths[0][0].replace('stroke-width="5.5"', 'stroke-width="9"')
        return svg[:paths[0].start()] + halo + svg[paths[0].end():pin.start()] + body + ring + svg[pin.end():]
    width, dash = {"sometimes": ("3", "5.5 3.5"), "steps": ("4", "7 4")}[shape]
    body = re.sub(r'stroke-width="[\d.]+"', f'stroke-width="{width}" stroke-dasharray="{dash}"', pin[0])
    return svg[:pin.start()] + body + svg[pin.end():]


for path in sorted(PINS.glob("*.svg")):
    found = re.search(r"-(step-free|sometimes|steps)(?=-restroom|$)", path.stem)
    if found and not path.stem.endswith("-unchecked"):
        path.with_name(f"{path.stem}-unchecked.svg").write_text(dashed(path.read_text(), found[1]))
