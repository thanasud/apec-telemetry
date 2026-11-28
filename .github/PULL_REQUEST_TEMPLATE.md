## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

Select the Conventional Commit type that best matches this PR:

- [ ] `feat` — New feature
- [ ] `fix` — Bug fix
- [ ] `docs` — Documentation only
- [ ] `refactor` — Code change that neither fixes a bug nor adds a feature
- [ ] `test` — Adding or updating tests
- [ ] `chore` — Maintenance, dependencies, or tooling
- [ ] `ci` — CI/CD workflow or repository automation

## Checklist

- [ ] `npm test` passes
- [ ] `npm run build` succeeds, and `dist/index.html` is committed if `ui/` changed
- [ ] `agy plugin validate --strict .` passes
- [ ] UI changes include screenshots in both **light and dark** themes at **420px** width
- [ ] User-facing UI strings are updated in both **Thai (TH)** and **English (EN)**
- [ ] Privacy check: no real conversation content, local file paths, or email addresses are present in commits, fixtures, or screenshots
