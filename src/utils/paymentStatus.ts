// Shared helpers for checking pre-authorisation card hold status across customer and technician screens

const HOLD_AUTHORIZED_PAYMENT_STATUSES = new Set([
  "hold_authorized",
  "hold_authorised",
  "authorized",
  "authorised",
  "deposit_authorized",
  "captured",
  "partially_captured",
  "completed",
  "succeeded",
]);

const HOLD_AUTHORIZED_HOLD_STATUSES = new Set([
  "authorized",
  "authorised",
  "requires_capture",
  "captured",
  "succeeded",
]);

const HOLD_PENDING_PAYMENT_STATUSES = new Set([
  "deposit_paid",
  "paid",
  "unpaid",
  "pending",
  "0",
  "1",
]);

const HOLD_APPROVAL_PHRASES = [
  "pre-authoris",
  "pre-authoriz",
  "pre authoris",
  "pre authoriz",
  "hold authoris",
  "hold authoriz",
  "hold approved",
  "hold successful",
];

const HOLD_NEGATIVE_WORDS = [
  "pending",
  "required",
  "please approve",
  "failed",
  "declined",
  "expired",
];

export function isBookingHoldAuthorized(booking: any, extra?: any): boolean {
  const rawPaymentStatus = booking?.payment_status ?? extra?.payment_status ?? "";
  const pStatus = String(rawPaymentStatus).toLowerCase().trim();

  if (HOLD_AUTHORIZED_PAYMENT_STATUSES.has(pStatus)) {
    return true;
  }

  if (
    booking?.hold_authorized === true ||
    booking?.hold_authorized === 1 ||
    booking?.hold_authorized === "1" ||
    booking?.hold_authorised === true ||
    booking?.hold_authorised === 1 ||
    booking?.hold_authorised === "1"
  ) {
    return true;
  }

  if (
    extra?.verification?.step_2_authorised === true ||
    extra?.verification?.booking_fully_secured === true
  ) {
    return true;
  }

  const holdStatus = String(booking?.hold_status || extra?.hold_status || "")
    .toLowerCase()
    .trim();
  if (HOLD_AUTHORIZED_HOLD_STATUSES.has(holdStatus)) {
    return true;
  }

  const numericStatus = Number(booking?.status ?? extra?.status);
  if ([3, 8, 4].includes(numericStatus)) {
    return true;
  }

  return false;
}

export function isBookingHoldExplicitlyPending(booking: any, extra?: any): boolean {
  if (isBookingHoldAuthorized(booking, extra)) {
    return false;
  }

  const rawPaymentStatus = booking?.payment_status ?? extra?.payment_status ?? "";
  const pStatus = String(rawPaymentStatus).toLowerCase().trim();

  if (HOLD_PENDING_PAYMENT_STATUSES.has(pStatus)) {
    return true;
  }

  if (
    booking?.hold_authorized === false ||
    booking?.hold_authorized === 0 ||
    booking?.hold_authorized === "0" ||
    booking?.hold_authorised === false ||
    booking?.hold_authorised === 0 ||
    booking?.hold_authorised === "0"
  ) {
    return true;
  }

  const stage = String(extra?.stage || "").toLowerCase().trim();
  if (stage === "authorize_hold" || stage === "hold_required") {
    return true;
  }

  return false;
}

export function hasHoldApprovedNotification(
  notifications: any[],
  bookingId?: string | number,
  bookingCode?: string
): boolean {
  if (!Array.isArray(notifications) || notifications.length === 0) {
    return false;
  }

  const normalizedId = bookingId !== undefined && bookingId !== null ? String(bookingId).trim() : "";
  const normalizedCode = bookingCode ? String(bookingCode).trim().toLowerCase() : "";

  return notifications.some((n: any) => {
    const combined = `${n?.title || ""} ${n?.message || ""}`.toLowerCase();
    const matchesBooking =
      (normalizedId && n?.booking_id !== undefined && String(n.booking_id).trim() === normalizedId) ||
      (normalizedCode && combined.includes(normalizedCode)) ||
      (normalizedId && combined.includes(normalizedId.toLowerCase()));

    if (!matchesBooking) {
      return false;
    }

    const hasApprovalPhrase = HOLD_APPROVAL_PHRASES.some((phrase) => combined.includes(phrase));
    if (!hasApprovalPhrase) {
      return false;
    }

    const hasNegativeWord = HOLD_NEGATIVE_WORDS.some((word) => combined.includes(word));
    return !hasNegativeWord;
  });
}
