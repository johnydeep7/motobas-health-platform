# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through GitHub's
[private vulnerability reporting](https://github.com/johnydeep7/motobas-health-platform/security/advisories/new)
on this repository. Reports are read by the maintainer only.

Please include what you found, where (URL or file), and how it could be reproduced. We aim to reply within
a few days.

## Scope

- This repository and the site it serves (https://motobas-web.onrender.com).
- Patient data is not to be collected, downloaded or shared while testing. Use your own test account and
  stop as soon as you have shown the problem.

## What we already do

- Dependency alerts (Dependabot), CodeQL code scanning, secret scanning and a secret scan on every pull
  request are enabled on this repository.
- Production secrets live only in the hosting provider's environment, never in this repository.
- Access to the production database and the admin panel is limited to the owner.
