import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { CREATE_ORDER_FIELDS } from './models';
import { classifyCreateError, classifyCreateSuccess } from './order-create-response';

function httpError(status: number, body: unknown = null, headers: Record<string, string> = {}): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, headers: new HttpHeaders(headers), url: '/api/orders' });
}

describe('classifyCreateSuccess', () => {
  const order = { id: 'a', customerName: 'Acme', totalAmount: 1250, currency: 'EUR', status: 'draft', createdAt: '2026-11-28T23:30:00.123456+00:00' };

  it('RC-1: a valid order is the created outcome, with the order from the body', () => {
    expect(classifyCreateSuccess(order)).toEqual({ kind: 'created', order });
  });

  it.each([
    ['null', null],
    ['an empty string', ''],
    ['an HTML string', '<html></html>'],
    ['an array', [order]],
    ['a list page', { items: [order], page: 1, pageSize: 20, totalCount: 1 }],
    ['an order without currency', { ...order, currency: undefined }],
    ['an order with a string total', { ...order, totalAmount: '1250' }],
    ['an order with an unparseable createdAt', { ...order, createdAt: 'not a date' }],
  ])('RC-2: %s is an unknown outcome', (_name, body) => {
    expect(classifyCreateSuccess(body)).toEqual({ kind: 'unknown' });
  });
});

describe('classifyCreateError', () => {
  it.each(CREATE_ORDER_FIELDS)("RC-3: a 400 with the key %s gives fields with that key's messages", (key) => {
    const result = classifyCreateError(httpError(400, { errors: { [key]: [`${key} is bad.`, 'second'] } }));

    expect(result).toEqual({ kind: 'fields', fieldErrors: { [key]: [`${key} is bad.`, 'second'] }, otherMessages: [] });
  });

  it('RC-4: a 400 with a create key and another key gives fields with the other messages', () => {
    const result = classifyCreateError(httpError(400, { errors: { page: ['x is bad.'], currency: ['currency is bad.'] } }));

    expect(result).toEqual({ kind: 'fields', fieldErrors: { currency: ['currency is bad.'] }, otherMessages: ['x is bad.'] });
  });

  it.each([
    ['another key', { errors: { status: ['status is bad.'] } }, ['status is bad.']],
    ['several other keys, in body order', { errors: { b: ['two.'], a: ['one.'] } }, ['two.', 'one.']],
    ['no errors', { title: 'x' }, []],
    ['a string body', 'Bad Request', []],
    ['a null body', null, []],
    ['an errors array', { errors: ['x'] }, []],
    ['a create key with no string message', { errors: { currency: [1, ''], other: ['other is bad.'] } }, ['other is bad.']],
  ])('RC-5: a 400 with %s gives request', (_name, body, messages) => {
    expect(classifyCreateError(httpError(400, body))).toEqual({ kind: 'request', messages });
  });

  it('RC-6: non-string and empty message entries are ignored', () => {
    const result = classifyCreateError(httpError(400, { errors: { totalAmount: ['bad.', 5, null, '', { a: 1 }] } }));

    expect(result).toEqual({ kind: 'fields', fieldErrors: { totalAmount: ['bad.'] }, otherMessages: [] });
  });

  it('RC-7: 401, 403 and 413 give their own outcome with any body', () => {
    expect(classifyCreateError(httpError(401, '<html>'))).toEqual({ kind: 'unauthenticated' });
    expect(classifyCreateError(httpError(403, { errors: { currency: ['x'] } }))).toEqual({ kind: 'forbidden' });
    expect(classifyCreateError(httpError(413, { detail: 'secret' }))).toEqual({ kind: 'too-large' });
  });

  it.each([
    ['7', 7], ['1', 1], [undefined, null], ['0', null], ['-1', null], ['1.5', null], ['Wed, 21 Oct 2026 07:28:00 GMT', null], ['', null],
  ])('RC-8: a 429 reads Retry-After %j as %j', (header, expected) => {
    const headers: Record<string, string> = header === undefined ? {} : { 'Retry-After': header };

    expect(classifyCreateError(httpError(429, { title: 'Too many requests.' }, headers))).toEqual({
      kind: 'rate-limited', retryAfterSeconds: expected,
    });
  });

  it.each([404, 405, 408, 409, 415, 422, 499])('RC-9: the other 4xx status %i gives rejected and no body text', (status) => {
    const result = classifyCreateError(httpError(status, { detail: 'internal text' }));

    expect(result).toEqual({ kind: 'rejected' });
    expect(JSON.stringify(result)).not.toContain('internal text');
  });

  it.each([0, 500, 502, 503, 504, 599])('RC-10: status %i is an unknown outcome, not a retry state', (status) => {
    expect(classifyCreateError(httpError(status, { detail: 'internal text' }, { 'Retry-After': '5' }))).toEqual({ kind: 'unknown' });
  });

  it.each([200, 201, 204, 302])('RC-11: an HttpErrorResponse with status %i (an unreadable 2xx) is an unknown outcome, never rejected', (status) => {
    expect(classifyCreateError(httpError(status, 'not json'))).toEqual({ kind: 'unknown' });
  });

  it('RC-12: a non-HTTP error is an unknown outcome and the result never holds the error', () => {
    for (const failure of [new URIError('URI malformed'), new TypeError('x'), 'boom', undefined, null]) {
      expect(classifyCreateError(failure)).toEqual({ kind: 'unknown' });
    }
  });
});
