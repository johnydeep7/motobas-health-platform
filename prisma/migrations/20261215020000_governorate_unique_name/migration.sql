-- One row per governorate. The duplicates that made every district dropdown list six «كفر الشيخ» were removed through
-- the admin panel before this ran; the index is what stops a hand insert or a reseed from bringing them back.
CREATE UNIQUE INDEX "governorates_name_ar_key" ON "governorates"("name_ar");
