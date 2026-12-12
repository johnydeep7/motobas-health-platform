# Directory import history, 2026-12-05

Nothing in this folder is read by a script. `prisma/seed/directory-metoubes.json` is the live seed;
these files are the closed record of how it was built.

- `directory-batch-2026-12-05*.json` (a to f): the batches that were imported, one round of research each.
- `directory-candidates-held.json`: the places that were held back and why, plus the note saying what
  resolved them. It cross-references the batch files by name.
- `directory-data-quality-2026-12-05.json`: the field-level corrections found in that pass.

They are kept because they are the evidence trail behind the 119 places that were confirmed on the
owner's responsibility: which source said what, and what was rejected. Deleting them would leave the
directory's provenance unexplained. `docs/DIRECTORY-SEED.md` covers how the live seed is imported.
