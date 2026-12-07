/**
 * Fixaplex - Initial Service Area Validation
 * 
 * Customers may book a service only if their service address falls within one of the following
 * Eircode routing keys:
 * - D02 - Dublin 2
 * - D04 - Dublin 4
 * - D06 - Dublin 6
 * - D6W - Dublin 6W
 * - D07 - Dublin 7
 * - D08 - Dublin 8
 */

export const ALLOWED_EIRCODE_ROUTING_KEYS = new Set([
  'D02', // Dublin 2
  'D04', // Dublin 4
  'D06', // Dublin 6
  'D6W', // Dublin 6W
  'D07', // Dublin 7
  'D08', // Dublin 8
]);

// Keep backward compatibility alias if imported elsewhere
export const DUBLIN_ROUTING_KEYS = ALLOWED_EIRCODE_ROUTING_KEYS;

export const OUT_OF_AREA_MESSAGE =
  "Sorry, Fixaplex is not available in your area yet. We're expanding our service coverage, so please check back soon.";

export interface EircodeValidationResult {
  isValid: boolean;
  normalized: string;
  isOutsideServiceArea: boolean;
  errorMessage?: string;
}

/**
 * Validates whether an entered string is a valid Eircode within the active launch service area.
 */
export function validateDublinEircode(input: string): EircodeValidationResult {
  if (!input || !input.trim()) {
    return {
      isValid: false,
      normalized: '',
      isOutsideServiceArea: false,
      errorMessage: 'Please enter your Eircode.',
    };
  }

  // Strip spaces, dashes, and convert to uppercase
  const clean = input.trim().toUpperCase().replace(/[\s-]/g, '');

  let routingKey = '';

  if (clean.length >= 3) {
    if (/^D\d[A-Z0-9]{4}$/.test(clean)) {
      // Normalize e.g. D2X285 -> D02
      routingKey = `D0${clean[1]}`;
    } else {
      routingKey = clean.substring(0, 3);
    }
  } else if (/^D\d{1,2}$/.test(clean) || clean === 'D6W') {
    const num = clean.replace('D', '');
    routingKey = num.length === 1 ? `D0${num}` : `D${num}`;
  }

  // Check if routing key is in our active launch scope (D02, D04, D06, D6W, D07, D08)
  if (routingKey && ALLOWED_EIRCODE_ROUTING_KEYS.has(routingKey)) {
    return {
      isValid: true,
      normalized: clean.length === 7 ? `${clean.substring(0, 3)} ${clean.substring(3)}` : clean,
      isOutsideServiceArea: false,
    };
  }

  // If input format is recognizable but outside the allowed initial service areas
  return {
    isValid: false,
    normalized: clean,
    isOutsideServiceArea: true,
    errorMessage: OUT_OF_AREA_MESSAGE,
  };
}
