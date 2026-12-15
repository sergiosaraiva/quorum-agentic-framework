import { HttpErrorResponse } from '@angular/common/http';
import { CREATE_ORDER_FIELDS, CreateOrderField, OrderResponse } from './models';
import {
  STATUS_BAD_REQUEST,
  STATUS_FORBIDDEN,
  STATUS_PAYLOAD_TOO_LARGE,
  STATUS_TOO_MANY_REQUESTS,
  STATUS_UNAUTHORIZED,
  isOrder,
  isRecord,
  messagesOf,
  retryAfterSecondsOf,
} from './orders-response';

export type CreateFieldErrors = Partial<Record<CreateOrderField, readonly string[]>>;

/** What a create answer means for the screen (VS-001 R4, S2b "State matrix"). Never holds the error object itself. */
export type CreateOutcome =
  | { kind: 'created'; order: OrderResponse }
  | { kind: 'fields'; fieldErrors: CreateFieldErrors; otherMessages: readonly string[] }
  | { kind: 'request'; messages: readonly string[] }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'too-large' }
  | { kind: 'rate-limited'; retryAfterSeconds: number | null }
  | { kind: 'rejected' }
  | { kind: 'unknown' };

const FIRST_CLIENT_ERROR = 400;
const LAST_CLIENT_ERROR = 499;

function isCreateField(key: string): key is CreateOrderField {
  return (CREATE_ORDER_FIELDS as readonly string[]).includes(key);
}

function classifyBadRequest(body: unknown): CreateOutcome {
  const errors = isRecord(body) ? body['errors'] : undefined;
  if (!isRecord(errors)) {
    return { kind: 'request', messages: [] };
  }

  const fieldErrors: CreateFieldErrors = {};
  const otherMessages: string[] = [];
  let hasFieldMessage = false;
  for (const [key, value] of Object.entries(errors)) {
    const messages = messagesOf(value);
    if (isCreateField(key)) {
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
  // No create field holds a message: every message is alert-level, in body order, including any under an empty field key.
  return { kind: 'request', messages: Object.values(errors).flatMap(messagesOf) };
}

/** A 2xx answer: a valid order is the success; any other body is a failure of unknown outcome (the order may exist, TQ-030). */
export function classifyCreateSuccess(body: unknown): CreateOutcome {
  return isOrder(body) ? { kind: 'created', order: body } : { kind: 'unknown' };
}

/**
 * Maps a failed create request to a screen outcome. Only `errors` messages are read from a 400 (fixed server text that never
 * echoes input, BQ-024); `title`, `detail` and the body of every other status are never read or shown. Status 0, a 5xx
 * (503 included, WA-2), a 2xx the client could not read and a non-HTTP error are unknown: the server may have stored the
 * order, so nothing here asks for a retry (TQ-030).
 */
export function classifyCreateError(error: unknown): CreateOutcome {
  if (!(error instanceof HttpErrorResponse)) {
    return { kind: 'unknown' };
  }
  switch (error.status) {
    case STATUS_BAD_REQUEST:
      return classifyBadRequest(error.error);
    case STATUS_UNAUTHORIZED:
      return { kind: 'unauthenticated' };
    case STATUS_FORBIDDEN:
      return { kind: 'forbidden' };
    case STATUS_PAYLOAD_TOO_LARGE:
      return { kind: 'too-large' };
    case STATUS_TOO_MANY_REQUESTS:
      return { kind: 'rate-limited', retryAfterSeconds: retryAfterSecondsOf(error) };
    default:
      return error.status >= FIRST_CLIENT_ERROR && error.status <= LAST_CLIENT_ERROR ? { kind: 'rejected' } : { kind: 'unknown' };
  }
}
