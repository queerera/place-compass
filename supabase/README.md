# Database

- `migrations/`: the tables, access rules and search, then the rubric questions and hand-picked places. `scripts/build_seed.py` writes the second file.
- `templates/code.html`: the sign-in email. After a change, paste it into both “Confirm sign up” and “Magic link or OTP” in the Supabase dashboard. Its logo is `public/icons/app-192.png`, which has to stay open to people without the password.
- `tests/run.sh`: runs the checks below in a throwaway database.
- `tests/accounts.sql`: checks who may read, share, remove and report.
- `tests/admin.sql`: checks what admins and local leaders may do, review, points, photos and the exchange with Queer Era.
- `tests/places.sql`: checks for an empty test database with the migrations applied. It adds 370,000 made-up places, so never run it on the live database.

`map_places` comes from OpenStreetMap and Overture Maps under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Never copy its names, addresses or locations into the other tables or into Queer Era.

## Admin area

Every function that starts with `admin_` looks up the person's role in the `staff` table and refuses everyone else. Admins also need a code from an authenticator app each time they sign in. Local leaders only need the emailed code, can only work in their own area, and never see who shared something. Everything done is kept in `admin_log`, and most of it can be undone there. Erasing an account and deleting a photo can't.

### Setting it up

1. Apply the three `20270102…` migrations in order.
2. In the Supabase dashboard, under Authentication, check that authenticator apps (TOTP) are on for both enrolling and verifying.
3. Make the first admin in the SQL editor, once that person has signed in to the app. Later admins are added at `/admin`.

   ```sql
   insert into public.staff (member_id, role)
   select m.id, 'admin' from public.members m join auth.users u on u.id = m.id where u.email = 'name@example.org';
   ```

4. For email alerts, add a secret named `resend_key` in the Supabase dashboard's Vault, with a Resend key that may only send. Alerts go to support@queerera.org. To use another address, add a secret named `alert_to`. Without the key, no alerts are sent and everything else works.

If an admin loses their phone, remove their authenticator app in the SQL editor: `delete from auth.mfa_factors where user_id = '…'`. They set up a new one the next time they open `/admin`.

### Answers to and from Queer Era

The two databases never touch. For answers coming in, run this on the Queer Era database, which only reads, and save the result as JSON:

```sql
select id, name, latitude, longitude, accessibility_flags - 'onsite_housing' as accessibility_flags, accessibility_updated_on
from core.places
where status = 'approved' and not coalesce(is_unlisted, false) and not coalesce(hide_from_directory, false)
  and accessibility_updated_on is not null;
```

Open the file at `/admin`, under Queer Era, and tick the places that are the same. The file going out is a list of `{"ref": Queer Era's id, "answers": {question: {"answer" or "capacity", "on"}}}`, with verified answers only.
