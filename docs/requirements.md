# Requirements (v0.1 draft)

## 1. Context
Customer: medium-scale safety equipment supplier (fire extinguishers, harnesses, helmets, respirators, gloves, signage). Mostly B2B customers, some walk-in. Items often have expiry, inspection or certification dates.

## 2. User roles
- **Admin** – users, settings, all data
- **Manager** – purchasing, reports, promotions approval, alerts
- **Cashier / Sales** – POS, quotations, invoices, customers
- **Storekeeper** – GRN, batch stock, adjustments

## 3. Functional requirements
### POS and sales
- FR1 Create sale/invoice with product search and barcode/SKU
- FR2 Support cash, card and credit-account payments
- FR3 Quotations convertible to invoices
- FR4 Discounts with reason; discounts above a threshold flagged for review
- FR5 Print/PDF invoice and receipt

### Inventory
- FR6 Products with system-generated item codes for new records, category, unit, reorder level, lead time, certification/standard field
- FR7 Batch-level stock with batch/serial number, expiry and inspection dates
- FR8 FEFO deduction on sale
- FR9 Purchase orders, supplier management, GRN (goods received note)
- FR10 Stock movement log and adjustments with reason (available in the Inventory screen)

### Customers and email (NEW)
- FR11 Customer records: company, contact person, email, phone, address, credit terms
- FR12 Marketing **consent** and unsubscribe status per customer (GDPR/PECR)
- FR13 Transactional emails: invoice, quotation, payment reminder
- FR14 Promotional emails: manual campaigns and **automated rules** (near-expiry stock offers, slow-moving offers, repeat-order reminders, new product announcements)
- FR15 Email templates, send log, delivery status; never email unsubscribed customers
- FR16 AI drafts campaigns and suggests target customers; **manager approves before sending**

### Alerts and forecasting
- FR17 Low stock / reorder suggestions (stock, demand, lead time)
- FR18 Expiry-risk and slow-moving alerts
- FR19 Review alerts for unusual discounts/adjustments (not proof of wrongdoing)
- FR20 Demand forecast per product

### AI assistant
- FR21 Natural-language questions answered only from verified database data
- FR22 Show the data/source behind each answer; say "no data" rather than guess

### Reports
- FR23 Sales, stock, expiry and campaign performance reports (PDF/CSV)

## 4. Non-functional requirements
- NFR1 Role-based access, hashed passwords, JWT
- NFR2 Secrets in `.env` only
- NFR3 Responsive web UI
- NFR4 Transactions are atomic (sale + stock update succeed together)
- NFR5 Audit trail on stock and price changes

## 5. Open questions (to confirm with the business / supervisor)
- Which payment methods and credit terms are used?
- Is VAT/tax handling required?
- Email provider (SMTP vs SendGrid)?
- Which products need serial-number tracking?

## 6. Evaluation
POS transaction accuracy, stock consistency, forecast error (MAE/MAPE), AI answer accuracy, alert usefulness, email rule correctness, user satisfaction survey.
