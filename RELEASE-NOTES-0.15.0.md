# 0.15.0
Ideas from global booking platforms, adapted for Metoubes and the villages around it. See docs/PLATFORM-STUDY.md for sources and decisions.

API: villages list, public service profile, nextSlotAt, reminders, patient reschedule with cutoff, village name search.
Web: village chips, next slot on cards, provider page, trust page, manage-by-link with reschedule, WhatsApp share (reference only), fixed horizontal overflow on search at 360 px.
App: village chips and next slot on search cards.
Tests: 44 integration tests (4 new). Telegram tests now clean their own rows so they can be re-run on the same database.

Not run: Docker, real Telegram, native Android or iOS, a real WhatsApp account, a real reminder on a device.
