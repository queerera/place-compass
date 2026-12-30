# Database

- `migrations/`: the tables, access rules and search, then the rubric questions and hand-picked places. `scripts/build_seed.py` writes the second file.
- `tests/places.sql`: checks for an empty test database with the migrations applied. It adds 370,000 made-up places, so never run it on the live database.

`map_places` comes from OpenStreetMap and Overture Maps under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Never copy its names, addresses or locations into the other tables or into Queer Era.
