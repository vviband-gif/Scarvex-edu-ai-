export interface PhoneCountryOption {
  iso2: string;
  name: string;
  dialCode: string;
  minDigits: number;
  maxDigits: number;
  example: string;
  nationalPattern?: RegExp;
}

export const DEFAULT_PHONE_COUNTRY_ISO = 'IN';

export const PHONE_COUNTRIES: PhoneCountryOption[] = [
  {
    iso2: 'IN',
    name: 'India',
    dialCode: '+91',
    minDigits: 10,
    maxDigits: 10,
    example: '98765 43210',
    nationalPattern: /^[6-9]\d{9}$/,
  },
  {
    iso2: 'US',
    name: 'United States',
    dialCode: '+1',
    minDigits: 10,
    maxDigits: 10,
    example: '555 234 5678',
    nationalPattern: /^[2-9]\d{9}$/,
  },
  {
    iso2: 'CA',
    name: 'Canada',
    dialCode: '+1',
    minDigits: 10,
    maxDigits: 10,
    example: '416 555 0199',
    nationalPattern: /^[2-9]\d{9}$/,
  },
  {
    iso2: 'GB',
    name: 'United Kingdom',
    dialCode: '+44',
    minDigits: 10,
    maxDigits: 10,
    example: '7700 900123',
    nationalPattern: /^7\d{9}$/,
  },
  {
    iso2: 'AE',
    name: 'United Arab Emirates',
    dialCode: '+971',
    minDigits: 9,
    maxDigits: 9,
    example: '50 123 4567',
    nationalPattern: /^5\d{8}$/,
  },
  {
    iso2: 'SG',
    name: 'Singapore',
    dialCode: '+65',
    minDigits: 8,
    maxDigits: 8,
    example: '8123 4567',
    nationalPattern: /^[89]\d{7}$/,
  },
  {
    iso2: 'AU',
    name: 'Australia',
    dialCode: '+61',
    minDigits: 9,
    maxDigits: 9,
    example: '412 345 678',
    nationalPattern: /^4\d{8}$/,
  },
  {
    iso2: 'DE',
    name: 'Germany',
    dialCode: '+49',
    minDigits: 10,
    maxDigits: 11,
    example: '1512 3456789',
    nationalPattern: /^1[5-7]\d{8,9}$/,
  },
  {
    iso2: 'FR',
    name: 'France',
    dialCode: '+33',
    minDigits: 9,
    maxDigits: 9,
    example: '6 12 34 56 78',
    nationalPattern: /^[67]\d{8}$/,
  },
  {
    iso2: 'JP',
    name: 'Japan',
    dialCode: '+81',
    minDigits: 10,
    maxDigits: 10,
    example: '90 1234 5678',
    nationalPattern: /^[789]0\d{8}$/,
  },
  {
    iso2: 'SA',
    name: 'Saudi Arabia',
    dialCode: '+966',
    minDigits: 9,
    maxDigits: 9,
    example: '50 123 4567',
    nationalPattern: /^5\d{8}$/,
  },
  {
    iso2: 'BD',
    name: 'Bangladesh',
    dialCode: '+880',
    minDigits: 10,
    maxDigits: 10,
    example: '1712 345678',
    nationalPattern: /^1[3-9]\d{8}$/,
  },
  {
    iso2: 'NP',
    name: 'Nepal',
    dialCode: '+977',
    minDigits: 10,
    maxDigits: 10,
    example: '98412 34567',
    nationalPattern: /^9[6-8]\d{8}$/,
  },
  {
    iso2: 'LK',
    name: 'Sri Lanka',
    dialCode: '+94',
    minDigits: 9,
    maxDigits: 9,
    example: '71 234 5678',
    nationalPattern: /^7\d{8}$/,
  },
  {
    iso2: 'MY',
    name: 'Malaysia',
    dialCode: '+60',
    minDigits: 9,
    maxDigits: 10,
    example: '12 345 6789',
    nationalPattern: /^1\d{8,9}$/,
  },
  {
    iso2: 'ID',
    name: 'Indonesia',
    dialCode: '+62',
    minDigits: 9,
    maxDigits: 12,
    example: '812 3456 7890',
    nationalPattern: /^8\d{8,11}$/,
  },
  {
    iso2: 'ZA',
    name: 'South Africa',
    dialCode: '+27',
    minDigits: 9,
    maxDigits: 9,
    example: '71 234 5678',
    nationalPattern: /^[6-8]\d{8}$/,
  },
  {
    iso2: 'NG',
    name: 'Nigeria',
    dialCode: '+234',
    minDigits: 10,
    maxDigits: 10,
    example: '802 123 4567',
    nationalPattern: /^[789]\d{9}$/,
  },
  {
    iso2: 'KE',
    name: 'Kenya',
    dialCode: '+254',
    minDigits: 9,
    maxDigits: 9,
    example: '712 345678',
    nationalPattern: /^[17]\d{8}$/,
  },
  {
    iso2: 'BR',
    name: 'Brazil',
    dialCode: '+55',
    minDigits: 10,
    maxDigits: 11,
    example: '11 91234 5678',
    nationalPattern: /^[1-9]{2}9?\d{8}$/,
  },
  {
    iso2: 'MX',
    name: 'Mexico',
    dialCode: '+52',
    minDigits: 10,
    maxDigits: 10,
    example: '55 1234 5678',
    nationalPattern: /^\d{10}$/,
  },
];

export function findPhoneCountry(isoOrDial?: string): PhoneCountryOption {
  const key = (isoOrDial || DEFAULT_PHONE_COUNTRY_ISO).trim();
  const upper = key.toUpperCase();
  return (
    PHONE_COUNTRIES.find((c) => c.iso2 === upper) ||
    PHONE_COUNTRIES.find((c) => c.dialCode === key) ||
    PHONE_COUNTRIES[0]
  );
}

export function maskPhoneNumber(e164: string): string {
  const clean = e164.trim();
  if (clean.length <= 6) return '••••';
  const prefixMatch = clean.match(/^(\+\d{1,3})/);
  const dial = prefixMatch ? prefixMatch[1] : clean.slice(0, 3);
  const rest = clean.slice(dial.length);
  if (rest.length <= 4) return `${dial} ${'•'.repeat(rest.length)}`;
  const tail = rest.slice(-4);
  const maskedBody = '•'.repeat(Math.max(2, rest.length - 4));
  return `${dial} ${maskedBody}${tail}`;
}

export type PhoneValidationResult =
  | {
      valid: true;
      e164: string;
      country: PhoneCountryOption;
      nationalDigits: string;
      masked: string;
    }
  | {
      valid: false;
      error: string;
    };

/**
 * Validates and normalizes a mobile number against country-specific rules and E.164.
 * Accepts either (countryIso2, nationalInput) or an explicit full E.164 string in rawInput.
 */
export function validateAndNormalizePhone(
  rawInput: string,
  countryIsoOrDial = DEFAULT_PHONE_COUNTRY_ISO,
): PhoneValidationResult {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Mobile number is required.' };
  }

  let country = findPhoneCountry(countryIsoOrDial);
  let digitsOnly = trimmed.replace(/[^\d+]/g, '');

  // If user pasted a full E.164 string starting with '+'
  if (digitsOnly.startsWith('+')) {
    const matchedCountry = [...PHONE_COUNTRIES]
      .sort((a, b) => b.dialCode.length - a.dialCode.length)
      .find((c) => digitsOnly.startsWith(c.dialCode));

    if (matchedCountry) {
      country = matchedCountry;
      digitsOnly = digitsOnly.slice(matchedCountry.dialCode.length);
    } else {
      const e164Digits = digitsOnly.slice(1);
      if (!/^[1-9]\d{6,14}$/.test(e164Digits)) {
        return {
          valid: false,
          error: 'Enter a valid international mobile number in E.164 format.',
        };
      }
      const normalized = `+${e164Digits}`;
      return {
        valid: true,
        e164: normalized,
        country,
        nationalDigits: e164Digits,
        masked: maskPhoneNumber(normalized),
      };
    }
  } else {
    digitsOnly = digitsOnly.replace(/\D/g, '');
    // Strip trunk leading zero commonly dialed locally (e.g. 09876543210 in India/UK)
    if (
      digitsOnly.startsWith('0') &&
      digitsOnly.length > country.minDigits
    ) {
      digitsOnly = digitsOnly.replace(/^0+/, '');
    }
    // If user typed country dial digits without '+' (e.g. 919876543210 for IN)
    const dialNumeric = country.dialCode.slice(1);
    if (
      digitsOnly.startsWith(dialNumeric) &&
      digitsOnly.length === dialNumeric.length + country.minDigits
    ) {
      digitsOnly = digitsOnly.slice(dialNumeric.length);
    }
  }

  if (!/^\d+$/.test(digitsOnly)) {
    return { valid: false, error: 'Mobile number may contain digits only.' };
  }

  if (digitsOnly.length < country.minDigits || digitsOnly.length > country.maxDigits) {
    const expected =
      country.minDigits === country.maxDigits
        ? `${country.minDigits}`
        : `${country.minDigits}-${country.maxDigits}`;
    return {
      valid: false,
      error: `Enter a valid ${expected}-digit ${country.name} (${country.dialCode}) mobile number.`,
    };
  }

  if (country.nationalPattern && !country.nationalPattern.test(digitsOnly)) {
    return {
      valid: false,
      error: `Invalid ${country.name} (${country.dialCode}) mobile number format (e.g. ${country.example}).`,
    };
  }

  const e164 = `${country.dialCode}${digitsOnly}`;
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) {
    return { valid: false, error: 'Phone number does not meet E.164 format requirements.' };
  }

  return {
    valid: true,
    e164,
    country,
    nationalDigits: digitsOnly,
    masked: maskPhoneNumber(e164),
  };
}

export function validateE164Phone(e164Input: string): PhoneValidationResult {
  const clean = String(e164Input || '').trim();
  if (!clean.startsWith('+')) {
    return {
      valid: false,
      error: 'Phone number must be in E.164 format starting with +.',
    };
  }
  return validateAndNormalizePhone(clean, DEFAULT_PHONE_COUNTRY_ISO);
}
