#!/usr/bin/env bash
# Run once AFTER commit-stage2.sh. Commits stage 3 on feature branches with YOUR identity/date.
set -e
merge() { git checkout main && git merge --no-ff "$1" -m "Merge $1"; }

git checkout -b feature/fefo-refactor-tests
git add backend/src/services/fefo.js backend/src/services/forecast.js backend/test backend/src/routes/sales.js backend/package.json backend/package-lock.json
git commit -m "refactor: extract FEFO allocation into a pure function; add unit tests for FEFO and forecasting"
merge feature/fefo-refactor-tests

git checkout -b feature/forecasting-reports
git add backend/src/routes/forecast.js backend/src/routes/reports.js backend/src/routes/invoices.js
git commit -m "feat: demand forecast with backtest, reports summary, CSV export and PDF invoices"
merge feature/forecasting-reports

git checkout -b feature/promotions
git add backend/src/services/promotions.js backend/src/services/scheduler.js backend/src/routes/promotions.js
git commit -m "feat: promotion rules, approval workflow and daily scheduler"
merge feature/promotions

git checkout -b feature/ai-assistant
git add backend/src/services/llm.js backend/src/services/snapshot.js backend/src/services/assistant.js backend/src/routes/assistant.js
git commit -m "feat: database-grounded AI assistant and AI campaign drafting"
git add backend/src/server.js backend/scripts
git commit -m "chore: wire new routes and scheduler; add demo seed script"
merge feature/ai-assistant

git checkout -b feature/frontend
git add frontend/package.json frontend/package-lock.json frontend/index.html frontend/vite.config.js frontend/src/main.jsx frontend/src/api.js frontend/src/styles.css frontend/src/App.jsx
git commit -m "feat(frontend): React app shell, login and role-based navigation"
git add frontend/src/pages/POS.jsx frontend/src/pages/Customers.jsx frontend/src/pages/Inventory.jsx
git commit -m "feat(frontend): POS, customers with consent, inventory and GRN screens"
git add frontend/src/pages
git commit -m "feat(frontend): dashboard, alerts, forecast, promotions and AI assistant screens"
merge feature/frontend

git add -A
git commit -m "docs: update README and progress log" || true
git tag -a v0.3 -m "Full feature set: frontend, promotions, forecasting, AI assistant, reports"
echo "Done. git push origin main --tags"
