#!/usr/bin/env bash
# Run once AFTER setup-git.sh. Commits stage 2 on feature branches with YOUR identity/date.
set -e
git checkout -b feature/auth
git add backend/package.json backend/src/middleware backend/src/routes/auth.js
git commit -m "feat(auth): JWT login, bcrypt hashing and role middleware"
git checkout main && git merge --no-ff feature/auth -m "Merge feature/auth"

git checkout -b feature/customers-products
git add backend/src/routes/customers.js backend/src/routes/products.js
git commit -m "feat: customers with marketing consent, and products API"
git checkout main && git merge --no-ff feature/customers-products -m "Merge feature/customers-products"

git checkout -b feature/stock-fefo-sales
git add backend/src/routes/stock.js backend/src/routes/sales.js
git commit -m "feat: GRN batch receiving, adjustments and FEFO sales in a DB transaction"
git checkout main && git merge --no-ff feature/stock-fefo-sales -m "Merge feature/stock-fefo-sales"

git checkout -b feature/email-alerts
git add backend/src/services backend/src/routes/alerts.js backend/src/routes/public.js
git commit -m "feat: email service with consent check, unsubscribe, and alert generation"
git add backend/src/server.js .env.example docs/progress-log.md
git commit -m "chore: wire routes, update env template and progress log"
git checkout main && git merge --no-ff feature/email-alerts -m "Merge feature/email-alerts"
git tag -a v0.2 -m "Backend core: auth, customers, FEFO sales, alerts, email"
echo "Done. git push origin main --tags"
