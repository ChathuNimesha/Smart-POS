# Smart POS & Inventory with an AI Business Assistant

Final Year Project 2026 – BEng (Hons) Software Engineering, Canterbury Christ Church University (Saegis Campus)
**Student:** Chathuri Nimesha Fernando (100197161) | **Supervisor:** Ms Ashani Gallage

A web-based POS and inventory platform for a **medium-scale safety equipment supply company**, with batch-level stock (FIFO), expiry/reorder alerts, demand forecasting, customer email automation (transactional + promotional) and a database-grounded AI business assistant.

## Tech stack
React (frontend) · Node.js/Express (backend) · MySQL · LLM API · REST · Git

## Structure
```
backend/    Express API
frontend/   React app
database/   schema.sql and seed data
docs/       requirements, design, progress log
```

## Getting started
```bash
# 1. Database
mysql -u root -p < database/schema.sql

# 2. Backend (http://localhost:4000)
cd backend
cp ../.env.example .env        # set DB_PASSWORD, JWT_SECRET (+ SMTP_* and LLM_API_KEY when ready)
npm install
npm run seed                   # optional demo data (admin@demo.com / Admin@1234)
npm run dev
npm test                       # unit tests (FIFO, forecasting)

# 3. Frontend (http://localhost:5173)
cd ../frontend && npm install && npm run dev
```
With no `SMTP_HOST`, emails are generated and logged but not delivered. With no `LLM_API_KEY`, the AI features return a clear "not configured" message.

## Features
- Roles: admin, manager, cashier, storekeeper, purchasing, finance (JWT)
- POS with batch-level FIFO deduction, credit sales, PDF invoices
- Batch stock adjustments with mandatory reasons and review alerts
- Sequential item codes for new products (`UN0001`, `UN0002`, ...)
- Dashboard with selectable monthly sales charts, unpaid invoices and outstanding balances
- Customers with recorded marketing consent and one-click unsubscribe
- Invoice emails automatically; promotional emails by daily rules or AI draft, **sent only after manager approval and only to consented customers**
- Automated near-expiry and slow-moving promotions can be configured by discount percentage and product selection
- Dashboard supports recording invoice payments by cash or credit with a received date
- Admin and finance roles can move and edit invoice PDF text boxes; saved layouts apply to existing and future PDFs
- Admins can create Finance accounts from Users; Finance accounts receive invoice history, PDF, and template-editor access only in the app.
- Alerts: low stock, expiry risk, slow moving, review (discounts/adjustments)
- Demand forecast (exponential smoothing), reorder suggestions, 14-day backtest (MAE, WAPE)
- AI assistant answering only from fixed, read-only database queries (no LLM-written SQL)
- Dashboard and sales CSV export
- Admin and finance roles can edit and preview the invoice PDF template; changes apply to all invoice PDFs.

## Roadmap
See `docs/progress-log.md` and the GitHub Milestones (Phases 0-9).
