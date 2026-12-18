export const BASE_URL = 'https://appapis.fixaplex.ie';
export const IMAGE_BASE_URL = 'https://fixaplex.ie';
export const LEGAL_URLS = {
  privacy: 'https://www.fixaplex.ie/privacy.html',
  terms: 'https://www.fixaplex.ie/terms.html',
  cookies: 'https://www.fixaplex.ie/cookies.html',
} as const;
export const STRIPE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ||
  'pk_test_51U5j2n36QYI9bT6q6FemcipCo546kS3mnghJksLSatTJwtj0qswTIAzHreFrLkdlQfRUtKbnQ6rhHu3t7lQ7Eb6r00yu61FfuA';
