# Release process

StockFlow follows [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **MAJOR** — breaking API or schema change that requires coordinated migration.
- **MINOR** — backwards-compatible feature.
- **PATCH** — backwards-compatible fix, documentation or dependency update.

## Version locations

| Location | Field |
| --- | --- |
| `backend/pyproject.toml` | `project.version` |
| `backend/app/core/version.py` | `APP_VERSION` |
| `frontend/package.json` | `version` |
| `frontend/src/components/layout/app-shell.tsx` | sidebar footer label |
| `CHANGELOG.md` | release section |

Keep these in sync in the release commit.

## Checklist

1. `main` is green in CI (backend tests, frontend build, Playwright).
2. `CHANGELOG.md` has an `Unreleased` section with user-visible changes.
3. Migrations reviewed:
   - no destructive operation without a backup plan;
   - `alembic upgrade head` tested on a copy;
   - downgrade path understood, even if not executed in production.
4. Version bumped in all locations above.
5. Local gates pass:
   ```cmd
   cd backend
   .venv\Scripts\python.exe -m ruff check .
   .venv\Scripts\python.exe -m ruff format --check .
   .venv\Scripts\python.exe -m pytest -q

   cd ..\frontend
   npm run typecheck
   npm run lint
   npm run build
   npm run e2e
   ```
6. Tag the commit: `git tag -a v1.0.0 -m "StockFlow 1.0.0"` and push the tag.
7. Deploy on Render; migrations run on backend boot. Confirm the deployed commit
   is the one that passed CI.
8. Post-deploy verification:
   - `https://stockflow-api-fo80.onrender.com/api/health/ready` returns `200`;
   - the Render frontend loads and reaches the API;
   - login works with an appropriately provisioned account;
   - open reports and confirm data is present.
9. Record the deployed revision and verification result in the release notes.

## Changelog format

```markdown
## [1.0.0] - 2026-12-02
### Added
- ...
### Fixed
- ...
### Changed
- ...
```

## Rollback

Roll back the application revision first. Only downgrade the schema when the
previous application version cannot read it, and only with a verified backup.
Render keeps previous deploys; use the Render dashboard to redeploy the last
known good commit. Neon point-in-time restore is the database rollback path.
