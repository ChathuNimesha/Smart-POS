module.exports = {
  name: process.env.COMPANY_NAME || 'SafeGuard Equipment Supplies (Pvt) Ltd',
  tagline: process.env.COMPANY_TAGLINE || 'Certified Industrial Safety & PPE Supplier',
  address: process.env.COMPANY_ADDRESS || 'No. 42, Industrial Park Road, Colombo 03',
  phone: process.env.COMPANY_PHONE || '+94 11 245 7890',
  email: process.env.COMPANY_EMAIL || 'sales@safeguard-pos.example',
  taxId: process.env.COMPANY_TAX_ID || 'VAT-REG-2026-8841',
  bank: {
    bankName: process.env.BANK_NAME || 'Commercial Bank of Ceylon PLC',
    accountName: process.env.BANK_ACCOUNT_NAME || 'SafeGuard Equipment Supplies (Pvt) Ltd',
    accountNumber: process.env.BANK_ACCOUNT_NO || '1004 5829 3301',
    branch: process.env.BANK_BRANCH || 'Colombo Corporate Branch (Code: 001)',
    swift: process.env.BANK_SWIFT || 'CCEYLKLX',
  },
};
