# 0.39.0

## Every place page is now built for Google, not only for people

The facility page and the directory place page used to render in the browser, so the HTML a crawler received was
"جاري التحميل...". Both are now server components: the place's name, address, phone, opening hours, services and prices
are in the HTML before a line of JavaScript runs.

- **Own address per page.** `/clinic/<branchId>` and `/directory/place/<listingId>` are the clean addresses. The old
  share links (`/clinic?id=…`, `/directory/place?id=…`) still open the same page and carry a canonical link to the
  clean one, so a link already sent on WhatsApp never breaks and Google never sees two copies.
- **Per-page metadata**, Arabic and right-to-left: a title built from the name, the type and the village; a description
  taken from what the facility wrote about itself (or built from the facts it did fill in); canonical, Open Graph and
  Twitter cards with the facility's own photo.
- **Structured data** (`application/ld+json`) typed by what the place is: `MedicalClinic`, `Pharmacy`, `Hospital`,
  `DiagnosticLab`, `Optician`, `MedicalBusiness`, `Physician`. It carries the name, address, map point, telephone,
  opening hours, and the services or products with their prices and availability. Only prices the facility confirmed
  are included, so nothing is invented.
- **A sitemap that lists every place.** `sitemap.xml` is built per request from `GET /directory/places` (active branches
  of verified organisations) and from the public directory, so a facility that publishes today is in it today.
  `robots.txt` keeps only the private screens out (`/admin`, `/staff`, `/provider`, `/manage-booking`, `/book`, `/api`).
- **The home page and the directory** carry their own title, description, canonical, share card and structured data
  (`WebSite` with a search action, and an `ItemList` of every place). No public page is left `noindex`.
- **The site's own address is one variable.** `NEXT_PUBLIC_SITE_URL` feeds every canonical link, sitemap entry and share
  link. Set it to his own domain and the whole site follows; with it unset the deployed address is used, so links are
  never relative.

## The fields Google reads, filled in by the facility itself

`«صفحة المكان»` (facility account and admin panel alike) now opens with a **«ظهورك على جوجل»** checklist of the six
fields Google reads, each marked مكتمل or ناقص with a sentence saying what Google does with it: intro, address, phone,
map point, opening hours, services or products with prices. The intro, address, phone and map point are edited right
there and saved; hours come from «مواعيد العمل» and prices from the catalogue on the same screen.

The facility could not edit its own address or phone before; both are now accepted on
`PATCH /organizations/:id/branches/:branchId/profile` (address 2–300 characters, phone digits only, `null` clears it),
and the admin can edit the organization intro from `/admin/manage` as well.

## Verification

- Web suite 304/304 (30 new tests), the API integration suite green file by file including five new tests for the public
  place list and the address/phone fields, typecheck and both production builds pass.
- Live checks on the deployed site: rendered HTML without JavaScript, the tags that land, the structured data parsed
  back, `sitemap.xml`, `robots.txt` and the canonical value on a real place page.
