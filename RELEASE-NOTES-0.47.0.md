# 0.47.0

## A bigger result card, and ad spaces that stay off until the owner says otherwise

Everything in this release is built and shipped **switched off**. The public site is byte for byte what it was: same
markup, same order, no banner, no photo. A new admin tab, «المفاتيح والمساحات», lists five switches with one sentence
each, and nothing this release added draws itself until its switch is on.

### The facility card

A place in the directory and in the search results can now be a proper card: the photo the facility set as its cover,
its name, kind and speciality, the area, «مفتوح دلوقتي» where hours are published, the nearest time a patient can
really book, and one clear action.

- Every field is drawn only when the data behind it exists. A place with no photo shows no picture frame; a place with
  nothing bookable gets «اتصل» or «التفاصيل» instead of a «احجز» button that leads to a form that cannot send. No
  ratings, no review counts, no invented times.
- The nearest slot is the earliest open slot of that organisation's own services, read from `availability_slots`, the
  same rows a booking would use.
- Facilities upload the picture themselves from their page panel, and pick which one is the cover («خليها الرئيسية»).
  The browser shrinks it twice before it is sent — one copy for the page, one 480-pixel copy for the card — so a card
  never downloads a full-size photo. The bytes live in `branch_photos` beside the photos that were already there, and
  the first photo a facility uploads becomes its cover by itself.
- The card keeps the `data-dir-*` hooks the in-browser filters already use, so filtering, its counts and its empty
  state keep working without a change.

### The ad spaces

One space above the search results and one banner on the home page. Each holds an ad with a picture, a link, a start
and end date and an on/off switch, all editable from the admin panel without touching code. An ad shows only when its
space's switch is on, the ad itself is on, and today (in Cairo) is inside its dates. Nothing is sold, nothing is billed,
and every ad carries the word «إعلان» on the picture.

The picture is one `<img>` with its own width and height and a fixed aspect ratio in CSS, so it reserves its space
before it loads and cannot shift the page; it loads lazily; and it offers a phone-sized copy through `srcset`, so a
phone on a slow connection never fetches the wide banner.

### Featured placement

A switch in the admin panel pins a facility to the top of its results — on the organisation and on the directory place
— and the pinned one carries the same «إعلان» mark. With `FEATURED_PLACEMENT` off the flag never leaves the database
and the order is exactly what it was.

### Tests

Seven integration cases against a real database: the switches start off and answer booleans only; with them off the
listing endpoint returns the same object shape it returned before; the card carries the cover photo, the real slot and
the service id only once its switches are on; a place nobody linked keeps a clean card; pinning leads its speciality
and the mark disappears with the switch; an ad shows only inside its dates and only while its space is on; a stranger
cannot flip a switch or add an ad, a script link and a fake image are refused; and every switch flip and ad change is
in the audit log. Eleven web cases: the card's fields appear only when the data exists, the photo is small and lazy,
«احجز» only where a booking would be accepted, «إعلان» only when pinned, the ad's link, label and reserved space, and
the page staying exactly as it was while every switch is off.

### Not verified

The card and the banner were not measured against the live site's Lighthouse numbers in this release, and no ad has
been run for real: with every switch off there is nothing new to measure.
