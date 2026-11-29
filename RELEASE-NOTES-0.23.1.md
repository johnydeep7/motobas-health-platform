# 0.23.1

## Directory: social-media research round (15 new UNVERIFIED listings)
Collected from public Facebook/Instagram pages of the businesses themselves (read through public mirrors, since Facebook blocks direct fetching without login). Nothing invented; every entry keeps its source URLs and stays UNVERIFIED and hidden until confirmed by the user or the provider, per the directory data rule.

New entries (Metoubes unless noted):
- Clinics/doctors: عماد المسلماني (باطنة وقلب), يسري عون (نساء وتوليد), أحمد العجمي (أطفال), علي غانم (أطفال), محمد أحمد رفعت فايد (قلب), غادة حمدي عاشور (باطنة وجهاز هضمي ومناظير), باسم الخمسيني (أسنان), رامي عبدالرافع (أسنان), أحمد عارف عون (أسنان), Pretty Smile د. إبراهيم الشماع (أسنان), صافي درويش (أسنان), الحسن حسني (عظام)
- Lab: معمل الفيروز (El Fayrouz Lab)
- Radiology: مركز DR Scan
- Hospital: مركز ولى العهد (أول طريق فوه مطوبس)

Counts: 54 entries total (was 39). 9 of the 15 new entries have a published phone; the rest are name+address only. All single-source, so they show as SINGLE, never CORROBORATED.
Duplicates avoided: صيدلية د. جيهان صابر, صيدليات د. باسم سامي, Dr.fayez pharmacy, عيادة د. محمد عابدين, مستشفى حميات مطوبس (already in the seed).

## Verified
- Seed validation passes; directory import test suite 5/5 passes (idempotent import, UNVERIFIED-only, conflict rules).
- Full integration suite 70/70 passes.

## Still not run
- Docker/compose (not available here), real Telegram, real Paymob, real money/refunds, push to a device, native Android/iOS builds. Legal/tax review and an independent security review remain open.
