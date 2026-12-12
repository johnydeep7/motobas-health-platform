# 0.49.0

## The directory reads by speciality, not by the words each place happened to use

The directory already held the specialities — as free text on every place. That is why «أطفال», «أطفال وحديثي الولادة»
and «اطفال» sit in three separate sections today, and why a patient scrolling the page cannot tell that they are the same
thing. This release gives the directory a speciality layer on top of the data it already has: one heading per
speciality, a count beside it, and a page per speciality.

It ships behind a seventh switch, **SPECIALTY_BROWSE**, off like every other switch in this release. With it off the
directory answers exactly what it answered before: the same sections, one per label, no index, and the same order.

### One speciality, whatever the place called it

`apps/api/src/common/specialty-groups.ts` maps the labels the places actually carry onto the specialities a family looks
for — «أطفال»، «أسنان»، «باطنة»، «نساء وتوليد»، «معامل التحاليل»، «صيدليات»، «مستشفيات» and the rest — with Arabic folding
so «أنف وأذن» and «انف واذن» meet. It adds no table and no taxonomy of its own: the groups are built from the labels the
places are already registered with.

- A label longer than the list knows («أطفال وحديثي ولادة», «تحليل طبي/معمل تحاليل») still lands in its speciality: the
  longest speciality the label carries wins, and only names long enough to mean something are tried, so a label that
  starts with «باطنة» is not stolen by the «قلب» inside it.
- A label nobody defined yet becomes its own speciality, named with the place's own words, so a new kind of place never
  disappears from the directory while the list catches up.
- «تخصص غير محدد» is nobody saying anything. It becomes no speciality at all, and the place keeps its own section.

### The index, and the page per speciality

`GET /directory/specialties` answers the specialities that hold a place today, with how many, in the order a family looks
for them. A speciality with nothing in it is not offered, so the index never sends a patient to an empty page.

`GET /directory/listings?group=children` narrows the directory to one speciality and answers with its sections and their
order. The directory page draws the index above the filters and heads each section with the speciality, and
`/directory?group=…` is that speciality's own page. Inside a speciality the order is the one a patient can act on: the
owner's pinned places first (still marked «إعلان»), then the places with a bookable slot, then the ones open right now,
then the confirmed ones, then by name.

The ordering reads the same real slot the facility card shows, without publishing the card's fields while the card
switch is off.

### Tests

Five API integration cases against a real database: off, the directory answers what it answered before and ignores a
group in the address; on, four spellings of «أطفال» gather under one heading and one count, an undefined label is its own
speciality in its own words, and «تخصص غير محدّد» is none; the group parameter narrows the answer and a key that matches
nothing answers nothing; inside a group the pinned place leads, then the bookable one; and off again the directory is
back to its old answer. Five web cases: the layer invisible while the switch is off and nothing extra requested, the
sections gathered under one heading in the API's order, the index links, the address asking for one speciality and
saying so, a speciality with nothing in it saying that instead of pretending the directory is empty, and the group
parameter ignored while the switch is off.

The full web suite (484 tests) and the existing directory, growth, facility and search API suites stay green.
