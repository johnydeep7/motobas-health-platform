# 0.51.0

## A page per village in the directory

The directory could be filtered by village but had no page a crawler could land on. Every village that holds a place now
has its own page, its own Arabic title and description, its own canonical address, and a line in the sitemap.

### What it adds

- `GET /directory/village-pages`: every village the directory really holds a place in, with how many and how many of
  those are confirmed, busiest first. Built from the places themselves, so a village with nothing in it is never
  offered and a place with no village named is no village page. Rejected places are not counted.
- `/directory/village/<name>`: server-rendered, reusing the directory's own filters and cards. The heading names the
  village, the summary gives the count, each speciality is its own section, and the other villages are links at the
  bottom so the page is a door into the directory rather than a dead end.
- Its metadata: a title naming the village, a description carrying the real count, a canonical link, Open Graph, and a
  `CollectionPage` with a breadcrumb trail and an `ItemList` of the places on it.
- The sitemap lists one entry per village when the public directory is on.
- With `PUBLIC_DIRECTORY_ENABLED` off, a village page answers 404 and is not indexed, exactly like the directory itself.

The plain result card moved into `_components/ResultCard.tsx` so the directory page and a village page draw the same card
from one place, with the same hooks the in-browser filters read.

### Tests

Two API integration cases against a real database: every village with a place is listed with its count and its confirmed
count, a rejected place is not counted, a place with no village named is no village, the list is busiest first; and the
village filter narrows the directory to that village and a village nobody is in answers nothing. Three web cases: the
village in the heading with its places and a way back, the other villages as links and not the one you are on, the page's
own title, description and canonical, and the 404 while the directory is off and for a village with nothing in it. The
full web suite (492) stays green.
