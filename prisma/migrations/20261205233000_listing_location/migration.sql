-- Optional map location for directory places (typed address stays in address_text).
ALTER TABLE "directory_listings" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;
