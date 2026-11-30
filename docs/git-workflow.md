# Git workflow
- `main` is always working. Work on `feature/<name>` branches, merge by pull request.
- Commit prefixes: `feat:` `fix:` `docs:` `test:` `chore:` `refactor:`
- Commit small and often. Reference issues: `closes #12`.
- Tag milestones: `git tag -a v0.1 -m "Auth and DB complete"`
- Never commit `.env` or API keys. Never rewrite or backdate history.
- Update `docs/progress-log.md` after each session.
