# 0.57.0

## Every place has its own online switch, and it is the only thing that decides

He asked for a switch beside every place in the admin panel: one tap to take a listing off the site or bring it back,
without opening the place and editing it, because he is about to go through the directory place by place and confirm
each one.

The panel already had a hide/show button, and it is worth saying what it really did. It wrote the place's **review**
status: hiding set it to `SUSPENDED`, showing set it to `VERIFIED`. That made two different questions one. Closing a
place threw away the fact that he had checked it, and opening one silently claimed he had. On a directory he is about
to review row by row, that is the wrong thing to get wrong.

So this is a new field, not the old one exposed.

### What it adds

- **`is_published` on `directory_listings`**, `BOOLEAN NOT NULL DEFAULT true`. It is the online switch; nothing else
  decides publication. `verification_status` keeps its own meaning: what he thinks of the place.
- **The switch** beside each name in «الأماكن»: a real switch reading «ظاهر أونلاين» in green or «مخفي» in grey, so a
  glance down the list says which places are closed. The row dims when it is off. It answers on the tap and asks the
  API behind it, so there is no page reload and no edit form; a refused flip puts the row back and says why.
- **A filter for it**, separate from the review filter: «الظاهر والمخفي» / «ظاهر أونلاين» / «مخفي». The counts line
  reads «ظاهر أونلاين N · مخفي M».
- **The audit log** records every flip as `DIRECTORY_LISTING_ACTIVATED` / `DIRECTORY_LISTING_DEACTIVATED` with
  `previousPublished` and `newPublished`, plus the review state it deliberately left alone. Tapping the side the switch
  is already on writes nothing and audits nothing.
- **One rule for every public read**: `publicListingWhere()` in `apps/api/src/directory/listing-visibility.ts`. The
  directory list, the village pages, the speciality index, the home page, the featured strip and a place's own page all
  read it, so the switch cannot mean one thing in the list and another on the map. The four copies of the old inline
  filter are gone.
- **A closed place's page is gone**: the place page is built from the directory list, so it 404s, and its booking
  endpoint answers 404 instead of serving services for a place that is not on the site.
- **Rejecting a place takes it offline** in the same transaction as the decision. The switch can bring it back, and the
  rejection stays on the record.

### The migration

`20261215120000_directory_listing_published` adds the column with `DEFAULT true`, then backfills: every place whose
review status was `SUSPENDED` or `REJECTED` — which is how the old button recorded "hidden" — gets
`is_published = false`. Nothing that is off the site today comes back by itself, and the places being added now start
visible without anyone setting the field.

### Costs

One boolean column and one index on a table of 119 rows, in the database that already exists. No new service, no new
dependency, no paid tier: the free Render and Neon plans are unchanged.

### Tests

- API: 116 unit tests pass. The directory-listings integration suite passes 11/11 against a throwaway Postgres,
  including the switch writing `is_published` without touching the review state, the audit row carrying both states, a
  second tap on the same side writing nothing, a closed place's booking endpoint answering 404, and a rejected place
  leaving the public page.
- Web: 14 tests in this area pass, plus the full web suite. The new ones cover the switch flipping in place without
  reloading the list, a refused flip putting itself back with the message, confirming a place without touching the
  switch, and the visibility filter reading a row with no field as visible.
- Typecheck and build pass for the API and the web app.

### What is unproven

The live site has not been walked with this change: GitHub is not connected to this agent's tools, and the browser's
file-upload commit path answered HTTP 400, so the branch could not be pushed and nothing was deployed. The proof the
owner asked for — close a place, see it gone from the directory and its page, open it again, screenshots at 390 and
1280 — is still owed, and is the first thing to do once the branch is on the repository.
