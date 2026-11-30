#!/usr/bin/env bash
# Run ONCE from inside the smart-pos folder. Creates real commits with YOUR identity and today's date.
set -e
git init
git branch -M main
# git config user.name "Your Name"; git config user.email "you@example.com"   # uncomment if not set globally

git add .gitignore README.md
git commit -m "chore: initial project structure and README"

git add .env.example docs/git-workflow.md
git commit -m "docs: add git workflow and env template"

git add docs/requirements.md
git commit -m "docs: add requirements v0.1 with customer email and promotions"

git add database/schema.sql
git commit -m "feat(db): add initial MySQL schema with batches, FEFO index, email and promotions"

git add backend/
git commit -m "feat(backend): express skeleton with DB pool and health endpoint"

git add frontend/ docs/progress-log.md
git commit -m "chore: frontend placeholder and progress log"

echo "Done. Now: git remote add origin <your-github-url> && git push -u origin main"
echo "You can delete setup-git.sh afterwards (or keep it)."
