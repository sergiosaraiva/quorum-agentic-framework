import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { FILTER_KEYS } from './models';
import { classifyOrdersError, isOrder, isOrderPage, waitText } from './orders-response';

function httpError(status: number, body: unknown = null, headers: Record<string, string> = {}): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, headers: new HttpHeaders(headers), url: '/api/orders?customerName=secret' });
}

function retryHeaders(value: string | undefined): Record<string, string> {
  return value === undefined ? {} : { 'Retry-After': value };
}

describe('classifyOrdersError', () => {
  it.each(FILTER_KEYS)('RS-1: a 400 with the key %s gives fields with that key\'s messages', (key) => {
    const result = classifyOrdersError(httpError(400, { errors: { [key]: [`${key} is bad.`, 'second'] } }));

    expect(result).toEqual({ kind: 'fields', fieldErrors: { [key]: [`${key} is bad.`, 'second'] }, otherMessages: [] });
  });

  it.each([
    ['page', { errors: { page: ['page must be at most 1000.'] } }, ['page must be at most 1000.']],
    ['pageSize', { errors: { pageSize: ['pageSize is bad.'] } }, ['pageSize is bad.']],
    ['another key', { errors: { other: ['other is bad.'] } }, ['other is bad.']],
    ['no errors', { title: 'x' }, []],
    ['a string body', 'Bad Request', []],
    ['a null body', null, []],
    ['an errors array', { errors: ['x'] }, []],
  ])('RS-2: a 400 with %s gives request', (_name, body, messages) => {
    expect(classifyOrdersError(httpError(400, body))).toEqual({ kind: 'request', messages });
  });

  it('RS-3: a 400 with customerName and page gives fields with otherMessages', () => {
    const result = classifyOrdersError(httpError(400, {
      errors: { page: ['page must be at most 1000.'], customerName: ['customerName must be at most 200 characters.'] },
    }));

    expect(result).toEqual({
      kind: 'fields',
      fieldErrors: { customerName: ['customerName must be at most 200 characters.'] },
      otherMessages: ['page must be at most 1000.'],
    });
  });

  it.each([
    ['7', 7], ['1', 1], [undefined, null], ['0', null], ['-1', null], ['1.5', null],
    ['Wed, 21 Oct 2026 07:28:00 GMT', null], ['', null], ['99999999999999999999', null],
  ])('RS-4: a 429 reads Retry-After %j as %j', (header, expected) => {
    const headers = retryHeaders(header);

    expect(classifyOrdersError(httpError(429, { title: 'Too many requests.' }, headers))).toEqual({
      kind: 'rate-limited', retryAfterSeconds: expected,
    });
  });

  it.each([['7', 7], [undefined, null], ['0', null], ['1.5', null], ['Wed, 21 Oct 2026 07:28:00 GMT', null]])(
    'RS-5: a 503 reads Retry-After %j as %j and returns no detail', (header, expected) => {
      const headers = retryHeaders(header);

      const result = classifyOrdersError(httpError(503, { detail: 'internal text' }, headers));

      expect(result).toEqual({ kind: 'unavailable', retryAfterSeconds: expected });
      expect(JSON.stringify(result)).not.toContain('internal text');
    });

  it('RS-6: a 401 gives unauthenticated with any body and a 403 gives forbidden', () => {
    expect(classifyOrdersError(httpError(401))).toEqual({ kind: 'unauthenticated' });
    expect(classifyOrdersError(httpError(401, '<html>'))).toEqual({ kind: 'unauthenticated' });
    expect(classifyOrdersError(httpError(401, { errors: { status: ['x'] } }))).toEqual({ kind: 'unauthenticated' });
    expect(classifyOrdersError(httpError(403, { errors: { status: ['x'] } }))).toEqual({ kind: 'forbidden' });
  });

  it('RS-7: status 0, 404, 500 and a non-HttpErrorResponse give failed', () => {
    for (const status of [0, 404, 500, 502, 504]) {
      expect(classifyOrdersError(httpError(status, 'text'))).toEqual({ kind: 'failed' });
    }
    expect(classifyOrdersError(new URIError('URI malformed'))).toEqual({ kind: 'failed' });
    expect(classifyOrdersError('boom')).toEqual({ kind: 'failed' });
    expect(classifyOrdersError(undefined)).toEqual({ kind: 'failed' });
  });

  it('RS-8: non-string and empty message entries are ignored', () => {
    const fields = classifyOrdersError(httpError(400, {
      errors: { status: ['status must be one of: draft.', 5, null, '', { a: 1 }], page: [7, ''] },
    }));
    const request = classifyOrdersError(httpError(400, { errors: { page: [1, null, '', 'page is bad.'] } }));

    expect(fields).toEqual({ kind: 'fields', fieldErrors: { status: ['status must be one of: draft.'] }, otherMessages: [] });
    expect(request).toEqual({ kind: 'request', messages: ['page is bad.'] });
  });

  it('RS-8: a filter key with no string message is not a field error', () => {
    expect(classifyOrdersError(httpError(400, { errors: { status: [1, ''], page: ['page is bad.'] } })))
      .toEqual({ kind: 'request', messages: ['page is bad.'] });
  });
});

describe('waitText', () => {
  it('RS-10: words the wait in whole seconds, singular for 1, and "a moment" without a value', () => {
    expect(waitText(7)).toBe('Wait 7 seconds');
    expect(waitText(1)).toBe('Wait 1 second');
    expect(waitText(null)).toBe('Wait a moment');
  });
});

describe('isOrder', () => {
  const order = { id: 'a', customerName: 'Acme', totalAmount: 10, currency: 'EUR', status: 'paid', createdAt: '2026-11-28T23:30:00Z' };

  it('RS-11: accepts a valid order and rejects a missing currency, a non-record and an unparseable createdAt', () => {
    expect(isOrder(order)).toBe(true);
    expect(isOrder({ ...order, currency: undefined })).toBe(false);
    expect(isOrder(null)).toBe(false);
    expect(isOrder([order])).toBe(false);
    expect(isOrder({ ...order, createdAt: 'x' })).toBe(false);
  });
});

describe('isOrderPage', () => {
  const order = { id: 'a', customerName: 'Acme', totalAmount: 10, currency: 'EUR', status: 'paid', createdAt: '2026-11-28T23:30:00.123456+00:00' };
  const page = { items: [order], page: 1, pageSize: 20, totalCount: 1 };

  it('RS-9: accepts +00:00 and Z forms and an empty page', () => {
    expect(isOrderPage(page)).toBe(true);
    expect(isOrderPage({ ...page, items: [{ ...order, createdAt: '2026-11-28T23:30:00Z' }] })).toBe(true);
    expect(isOrderPage({ items: [], page: 1, pageSize: 20, totalCount: 0 })).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', '<html></html>'],
    ['an array', []],
    ['a missing items field', { page: 1, pageSize: 20, totalCount: 0 }],
    ['a missing totalCount', { items: [], page: 1, pageSize: 20 }],
    ['pageSize 0', { ...page, pageSize: 0 }],
    ['page 0', { ...page, page: 0 }],
    ['a fractional page', { ...page, page: 1.5 }],
    ['a negative totalCount', { ...page, totalCount: -1 }],
    ['an item without id', { ...page, items: [{ ...order, id: undefined }] }],
    ['an item with a string total', { ...page, items: [{ ...order, totalAmount: '10' }] }],
    ['an item without currency', { ...page, items: [{ ...order, currency: undefined }] }],
    ['an item with a null currency', { ...page, items: [{ ...order, currency: null }] }],
    ['an item with a numeric currency', { ...page, items: [{ ...order, currency: 978 }] }],
    ['an unparseable createdAt', { ...page, items: [{ ...order, createdAt: 'not a date' }] }],
    ['a null item', { ...page, items: [null] }],
  ])('RS-9: rejects %s', (_name, body) => {
    expect(isOrderPage(body)).toBe(false);
  });
});
