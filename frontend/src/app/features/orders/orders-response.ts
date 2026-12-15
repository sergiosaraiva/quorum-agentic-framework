import { HttpErrorResponse } from '@angular/common/http';
import { FILTER_KEYS, FilterKey, OrderResponse, PagedResponse } from './models';

export type FieldErrors = Partial<Record<FilterKey, readonly string[]>>;

export type OrdersError =
  | { kind: 'fields'; fieldErrors: FieldErrors; otherMessages: readonly string[] }
  | { kind: 'request'; messages: readonly string[] }
  | { kind: 'rate-limited'; retryAfterSeconds: number | null }
  | { kind: 'unavailable'; retryAfterSeconds: number | null }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

// Fixed UI constants shared by the list and the create form: the locale and format of an amount (BC-005: two decimals).
export const DISPLAY_LOCALE = 'en-US';
export const TOTAL_FORMAT = '1.2-2';

export const STATUS_BAD_REQUEST = 400;
export const STATUS_UNAUTHORIZED = 401;
export const STATUS_FORBIDDEN = 403;
export const STATUS_PAYLOAD_TOO_LARGE = 413;
export const STATUS_TOO_MANY_REQUESTS = 429;
const STATUS_SERVICE_UNAVAILABLE = 503;
const RETRY_AFTER_HEADER = 'Retry-After';
const WHOLE_SECONDS = /^\d+$/;
const MIN_RETRY_AFTER_SECONDS = 1;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** "Wait 7 seconds", "Wait 1 second" or "Wait a moment" (UXA-7: fixed seconds, no countdown). */
export function waitText(seconds: number | null): string {
  if (seconds === null) {
    return 'Wait a moment';
  }
  return `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
}

/** Non-empty string entries only; anything else is ignored. */
export function messagesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && entry !== '') : [];
}

function isFilterKey(key: string): key is FilterKey {
  return (FILTER_KEYS as readonly string[]).includes(key);
}

/** Whole seconds of the Retry-After header, or null when absent, unreadable (cross-origin, TQ-023) or not a whole number of at least 1. */
export function retryAfterSecondsOf(error: HttpErrorResponse): number | null {
  const raw = error.headers.get(RETRY_AFTER_HEADER);
  if (raw === null || !WHOLE_SECONDS.test(raw)) {
    return null;
  }
  const seconds = Number(raw);
  return Number.isSafeInteger(seconds) && seconds >= MIN_RETRY_AFTER_SECONDS ? seconds : null;
}

function classifyBadRequest(body: unknown): OrdersError {
  const errors = isRecord(body) ? body['errors'] : undefined;
  if (!isRecord(errors)) {
    return { kind: 'request', messages: [] };
  }

  const fieldErrors: FieldErrors = {};
  const otherMessages: string[] = [];
  let hasFieldMessage = false;
  for (const [key, value] of Object.entries(errors)) {
    const messages = messagesOf(value);
    if (isFilterKey(key)) {
      if (messages.length > 0) {
        fieldErrors[key] = messages;
        hasFieldMessage = true;
      }
    } else {
      otherMessages.push(...messages);
    }
  }

  if (hasFieldMessage) {
    return { kind: 'fields', fieldErrors, otherMessages };
  }
  // No filter key holds a message: every message is alert-level, in body order, including any under an empty filter key.
  return { kind: 'request', messages: Object.values(errors).flatMap(messagesOf) };
}

/**
 * Maps a failed list request to a screen outcome (criteria 17 to 23). Only `errors` messages are read from a 400 (fixed
 * server text that never echoes input); `title`, `detail` and the body of every other status are never read or shown.
 */
export function classifyOrdersError(error: unknown): OrdersError {
  if (!(error instanceof HttpErrorResponse)) {
    return { kind: 'failed' };
  }
  switch (error.status) {
    case STATUS_BAD_REQUEST:
      return classifyBadRequest(error.error);
    case STATUS_UNAUTHORIZED:
      return { kind: 'unauthenticated' };
    case STATUS_FORBIDDEN:
      return { kind: 'forbidden' };
    case STATUS_TOO_MANY_REQUESTS:
      return { kind: 'rate-limited', retryAfterSeconds: retryAfterSecondsOf(error) };
    case STATUS_SERVICE_UNAVAILABLE:
      return { kind: 'unavailable', retryAfterSeconds: retryAfterSecondsOf(error) };
    default:
      return { kind: 'failed' };
  }
}

function isWholeNumberAtLeast(value: unknown, minimum: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum;
}

/** Guard for one order, shared by the list page and the create answer. */
export function isOrder(value: unknown): value is OrderResponse {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['customerName'] === 'string' &&
    typeof value['status'] === 'string' &&
    typeof value['totalAmount'] === 'number' &&
    typeof value['currency'] === 'string' &&
    typeof value['createdAt'] === 'string' &&
    !Number.isNaN(Date.parse(value['createdAt']))
  );
}

/** Guard for the 200 body: an HTML page or a changed shape must become the `failed` state, not a rendering error (criterion 23). */
export function isOrderPage(body: unknown): body is PagedResponse<OrderResponse> {
  return (
    isRecord(body) &&
    Array.isArray(body['items']) &&
    body['items'].every(isOrder) &&
    isWholeNumberAtLeast(body['page'], 1) &&
    isWholeNumberAtLeast(body['pageSize'], 1) &&
    isWholeNumberAtLeast(body['totalCount'], 0)
  );
}
