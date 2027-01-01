# Database

- `migrations/`: the tables, access rules and search, then the rubric questions and hand-picked places. `scripts/build_seed.py` writes the second file.
- `templates/code.html`: the sign-in email. After a change, paste it into both “Confirm sign up” and “Magic link or OTP” in the Supabase dashboard. Its logo is `public/icons/app-192.png`, which has to stay open to people without the password.
- `tests/run.sh`: runs the checks below in a throwaway database.
- `tests/accounts.sql`: checks who may read, share, remove and report.
- `tests/places.sql`: checks for an empty test database with the migrations applied. It adds 370,000 made-up places, so never run it on the live database.

`map_places` comes from OpenStreetMap and Overture Maps under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Never copy its names, addresses or locations into the other tables or into Queer Era.
