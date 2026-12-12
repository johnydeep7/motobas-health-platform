# 0.48.0

## A facility edits its own data, and the owner is the one who publishes it

Today a facility's own profile screen writes straight to the live rows, so a typo in an address is public the moment it
is saved. This release gives the owner the last word: a facility fills in what it wants changed and sends it, he sees
the request beside what patients read today, corrects any field, and approves. Only his approval writes to the live
tables, and those are the only thing a public page reads.

It ships behind a sixth switch, **FACILITY_REVIEW**, off like every other switch in this release. With it off the staff
screens save exactly as they do today; with it on, an edit becomes a request.

### What a facility sends

`POST /organizations/:org/branches/:branch/profile-submission` takes the same fields the panel already edits — the
place's name and type, its intro and logo, the address and the point on the map, the phone, the opening hours — plus
the services it wants published with their prices and durations. A note lets the facility say why.

- One open request per branch. A second submission adds to the open one field by field instead of replacing it, so
  fixing one thing does not silently withdraw the rest.
- The facility reads back its own state: is review on, is a request waiting, and what the last decision was — including
  whether the owner changed anything before publishing.
- With review on, the old live save refuses rather than quietly publishing around him.

### What the owner does

`GET /platform-admin/manage/profile-submissions` lists the queue with the live values beside each request, so the panel
can show a before-and-after per field without a second request. He can correct any field (`PATCH …/:id`), then approve
or reject with a reason. Approving writes the corrected copy onto the live rows in one transaction, closes any older
request for that branch, and is audited like every other admin action.

### Tests

Five API integration cases against a real database: with the switch off the panel saves live and submitting is refused;
with it on the live save is refused and the public page does not change; the queue carries the live values, a correction
is what publishes, hours and coordinates and services land, and the facility is told the owner changed something;
rejecting publishes nothing and keeps the reason; and another clinic cannot send for this branch while a stranger cannot
approve. Four web cases: the before-and-after table, approving as a single POST, a rejection without a reason being
refused, and the facility panel switching between submitting and saving live.

### Not verified

The facility and owner screens were not exercised on the live site in this release: with `FACILITY_REVIEW` off there is
nothing new to see there.
