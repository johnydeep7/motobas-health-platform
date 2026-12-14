-- A public booking now records which client made it: the app, the site, or a client that did not say.
ALTER TYPE "BookingSource" ADD VALUE IF NOT EXISTS 'APP';
ALTER TYPE "BookingSource" ADD VALUE IF NOT EXISTS 'UNKNOWN';
