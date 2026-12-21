const AppError = require('./errors');
const { GROUPS, ageFrom, daysFromToday } = require('./blood');

const clean = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim().replace(/\s+/g, ' ') : '');
const digits = (value) => clean(value).replace(/[\s-]/g, '');
// "lahore" and "LAHORE" become "Lahore", so cities always match.
const cityName = (value) => clean(value).toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

const rules = {
  text: (label, max) => (v) => {
    if (!clean(v)) return `${label} is required`;
    if (clean(v).length > max) return `${label} must be ${max} characters or fewer`;
  },
  optionalText: (label, max) => (v) => (clean(v).length > max ? `${label} must be ${max} characters or fewer` : undefined),
  cnic: (v) => (/^\d{5}-\d{7}-\d$/.test(clean(v)) ? undefined : 'Enter the CNIC as 12345-1234567-1'),
  mobile: (v) => (/^03\d{9}$/.test(digits(v)) ? undefined : 'Enter an 11-digit mobile number starting with 03'),
  phone: (v) => (/^0\d{9,10}$/.test(digits(v)) ? undefined : 'Enter a phone number with its code, e.g. 042-35905000'),
  password: (v) => {
    if (typeof v !== 'string' || v.length < 8) return 'Use at least 8 characters';
    if (Buffer.byteLength(v) > 72) return 'Use 72 characters or fewer';
  },
  gender: (v) => (['male', 'female', 'other'].includes(v) ? undefined : 'Choose a gender'),
  donorGroup: (v) => ([...GROUPS, 'unknown'].includes(v) ? undefined : 'Choose a blood group'),
  patientGroup: (v) => (GROUPS.includes(v) ? undefined : 'Choose a blood group'),
  donorDob: (v) => {
    const age = ageFrom(v);
    if (age === null) return 'Enter a full date of birth';
    if (age < 18 || age > 65) return 'Donors must be 18 to 65 years old';
  },
  optionalPastDate: (v) => {
    if (!clean(v)) return undefined;
    const age = ageFrom(v);
    if (age === null || age > 60) return 'Enter a valid date';
    if (daysFromToday(v) > 0) return 'This date is in the future';
  },
  whole: (label, min, max) => (v) => {
    const n = Number(v);
    if (clean(v) === '' || !Number.isInteger(n) || n < min || n > max) return `${label} must be a whole number from ${min} to ${max}`;
  },
  neededBy: (v) => {
    if (ageFrom(v) === null) return 'Choose a date';
    const days = daysFromToday(v);
    if (days < 0) return 'This date has already passed';
    if (days > 60) return 'Choose a date within the next 60 days';
  }
};

// Throws one error that lists every field with a problem.
function check(body, schema) {
  const fields = {};
  for (const [name, rule] of Object.entries(schema)) {
    const message = rule(body?.[name]);
    if (message) fields[name] = message;
  }
  if (Object.keys(fields).length) throw new AppError(400, 'Please check the highlighted fields.', fields);
}

module.exports = { clean, digits, cityName, rules, check };
