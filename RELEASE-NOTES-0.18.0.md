# 0.18.0: day report, statistics, forecast
- Day report with counts and full details for a branch, a whole clinic, or (admin) all clinics. Web and mobile screens.
- Statistics: per day, weekday, hour, services, cancel and no-show rates, new vs returning, trend.
- Simple explainable 7-day forecast with a confidence label; withheld when data is thin.
- Fix: logging into the admin page while a staff session cookie existed failed with a CORS-looking error (the CSRF check ran on login).
- Web staff page: clinic-wide owners and managers can now log in (all branches, reports).
- Tests: 63 integration tests pass. See docs/REPORTS.md.
