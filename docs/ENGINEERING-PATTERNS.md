# Engineering patterns applied (from a system-design video on real-time distributed systems)

The video (7:49, Arabic, a ride-hailing example) argues that AI-generated "CRUD that works on a laptop" fails under real load, and lists decisions an engineer must make explicitly. What we took, and what we did not, for a clinic booking platform:

| Pattern from the video | Used in Motobas? | Where / why |
|---|---|---|
| Conditional atomic update against race conditions (two drivers accept one trip) | Yes, already and now tested harder | Slot booking is `UPDATE ... WHERE booked_count < capacity`; status changes are `updateMany WHERE status = <expected>`. New test: two staff confirm one request into different slots at once, exactly one wins and exactly one slot is used. Existing test: concurrent bookings of a capacity-1 slot. |
| State machine with forbidden transitions | Yes, made explicit | `apps/api/src/booking/booking.state.ts`. Every status change passes `assertTransition`, so no code path can, for example, reopen a cancelled booking. Unit-tested. |
| Message queue for heavy work | Already had the pattern | Transactional outbox table + dispatcher with `SKIP LOCKED`, retries and backoff. WhatsApp/SMS and now push are sent from it, never inside the booking request. A full broker (RabbitMQ/Kafka) is not justified at this scale. |
| In-memory store (Redis) instead of hitting the disk | Yes, for rate limits | Shared Redis counters (atomic Lua INCR+TTL), tested across two API instances. Driver locations do not exist in this product. |
| Edge-case tests written first | Yes | Refresh-token replay and concurrent refresh, disabled-user refresh, expired tokens, push without patient data, bearer vs cookie admin login. |
| Write a spec, build in stages, review each stage | Yes | Each release re-reviews the whole project (typecheck, builds, all integration tests, a real browser run). Release notes list what was verified and what was not. |
| WebSockets for live location | No | Nothing moves in real time here. Staff lists refresh on pull; push covers "new booking". |
| H3 hexagonal spatial index | No | There is no nearest-driver search. Search is by village/district/service and a few thousand rows; plain indexed queries are right. Revisit only if "nearest clinic by GPS" becomes a feature. |
| Sharding / huge scale design | No | Premature for one district. The design (stateless API, Redis, Postgres) scales out first before anything exotic is needed. |
