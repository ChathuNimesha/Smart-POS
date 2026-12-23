export const isEmail = (value) => {
  const email = String(value || '').trim();
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

export const requiredText = (value) => String(value ?? '').trim().length > 0;

export const validPassword = (value) => String(value || '').length >= 8;

export const nonNegativeNumber = (value) =>
  String(value ?? '').trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;

export const positiveInteger = (value) =>
  String(value ?? '').trim() !== '' && Number.isInteger(Number(value)) && Number(value) > 0;
