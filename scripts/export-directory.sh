#!/usr/bin/env bash
# «نسخة مقروءة من بيانات الدليل»: a plain CSV + JSON copy of the directory, written outside the database.
#
# The nightly backup is an encrypted database dump: it restores the whole database, and nobody can read it without
# the passphrase. This is the other half: the 159 places, their hours and the villages, as a file a person can open.
# It reads only the directory tables, never a booking or a patient, so the copy holds nothing private.
#
#   DATABASE_URL=postgres://... scripts/export-directory.sh [OUTPUT_DIR]
#
# Writes, in OUTPUT_DIR (default ./directory-export):
#   directory-listings.csv · directory-hours.csv · villages.csv · export.json
# export.json carries the row count of every file, so a restore can be checked against it.
set -euo pipefail

OUT="${1:-directory-export}"
: "${DATABASE_URL:?set DATABASE_URL to the database you want to export}"
PSQL="${PSQL:-psql}"
# Prisma adds ?schema=public to the connection string; libpq does not accept that parameter.
URL=$(printf '%s' "$DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?&/?/')

mkdir -p "$OUT"

"$PSQL" "$URL" -v ON_ERROR_STOP=1 -q <<SQL
\copy (select key, kind, name_ar, specialty_ar, village_name_ar, address_text, phone, verification_status, is_published, latitude, longitude, hours_note, is_featured, verified_at, updated_at from directory_listings order by village_name_ar, name_ar, key) to '${OUT}/directory-listings.csv' with (format csv, header true)
\copy (select l.key as listing_key, h.weekday, h.is_closed, h.opens_at, h.closes_at, h.ends_next_day from directory_listing_hours h join directory_listings l on l.id = h.listing_id order by l.key, h.weekday, h.opens_at) to '${OUT}/directory-hours.csv' with (format csv, header true)
\copy (select g.name_ar as governorate, d.name_ar as district, v.name_ar as village from villages v join districts d on d.id = v.district_id join governorates g on g.id = d.governorate_id order by v.name_ar) to '${OUT}/villages.csv' with (format csv, header true)
SQL

# The manifest: when it was taken and how many rows each file holds. A restore reads the CSV back and compares.
COUNTS=$("$PSQL" "$URL" -At -F '|' -c "select (select count(*) from directory_listings), (select count(*) from directory_listing_hours), (select count(*) from villages)")
LISTINGS=$(printf '%s' "$COUNTS" | cut -d'|' -f1)
HOURS=$(printf '%s' "$COUNTS" | cut -d'|' -f2)
VILLAGES=$(printf '%s' "$COUNTS" | cut -d'|' -f3)

cat > "${OUT}/export.json" <<JSON
{
  "takenAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "tables": {
    "directory_listings": ${LISTINGS},
    "directory_listing_hours": ${HOURS},
    "villages": ${VILLAGES}
  },
  "files": {
    "directory-listings.csv": ${LISTINGS},
    "directory-hours.csv": ${HOURS},
    "villages.csv": ${VILLAGES}
  }
}
JSON

echo "exported: listings ${LISTINGS}, hours ${HOURS}, villages ${VILLAGES} -> ${OUT}"
