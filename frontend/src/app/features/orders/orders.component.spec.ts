import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { NO_FILTERS, OrderResponse } from './models';
import { OrdersComponent } from './orders.component';

const SEARCH = 'Search orders';
const CLEAR = 'Clear filters';
const TRY_AGAIN = 'Try again';
const FAILED_TEXT = 'Orders could not be loaded.';
const FIELDS_SUMMARY = 'The search was not run. Fix the marked filters and search again.';
const NOT_APPLIED = 'Your changes are not applied yet. Search to apply them.';
const INCOMPLETE_DATE = 'Enter a full date, or clear the field.';
const PAGE_SIZE = 20;

function order(id: string, customerName = `Customer ${id}`, overrides: Partial<OrderResponse> = {}): OrderResponse {
  return { id, customerName, totalAmount: 10, currency: 'EUR', status: 'draft', createdAt: '2026-01-01T00:00:00Z', ...overrides };
}

function pageOf(items: OrderResponse[], totalCount = items.length, page = 1) {
  return { items, page, pageSize: PAGE_SIZE, totalCount };
}

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Not found: ${what}`);
  }
  return value;
}

describe('OrdersComponent', () => {
  let fixture: ComponentFixture<OrdersComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(OrdersComponent);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;
    if (!el.isConnected) {
      document.body.appendChild(el); // focus assertions need a connected element
    }
  });

  afterEach(() => {
    http.verify();
    el.remove();
    vi.restoreAllMocks();
  });

  // ---- helpers ----

  async function settle(): Promise<void> {
    await fixture.whenStable();
  }

  /** Renders, and returns the request of the first load. */
  async function load(): Promise<TestRequest> {
    fixture.detectChanges();
    const request = http.expectOne((r) => r.url === '/api/orders');
    await settle();
    return request;
  }

  /** Renders and answers the first load with a page. */
  async function loaded(items: OrderResponse[] = [order('1')], totalCount = items.length, page = 1): Promise<void> {
    (await load()).flush(pageOf(items, totalCount, page));
    await settle();
  }

  /** The request a click or submit just sent. */
  function sent(): TestRequest {
    return http.expectOne((r) => r.url === '/api/orders');
  }

  function statusText(): string {
    return must(el.querySelector('[role="status"]'), 'status').textContent?.trim() ?? '';
  }

  function alertText(): string {
    return must(el.querySelector('[role="alert"]'), 'alert').textContent ?? '';
  }

  function control(label: string): HTMLInputElement & HTMLSelectElement {
    const labelEl = must(
      [...el.querySelectorAll('label')].find((l) => l.textContent?.trim() === label),
      `label ${label}`,
    );
    return must(el.querySelector<HTMLInputElement & HTMLSelectElement>(`#${labelEl.htmlFor}`), `control ${label}`);
  }

  function buttons(name: string): HTMLButtonElement[] {
    return [...el.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name);
  }

  function button(name: string): HTMLButtonElement {
    return must(buttons(name)[0], `button ${name}`);
  }

  async function type(label: string, value: string): Promise<void> {
    const input = control(label);
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await settle();
  }

  async function click(target: HTMLElement): Promise<void> {
    target.click();
    await settle();
  }

  function requestNames(request: TestRequest): string[] {
    return request.request.params.keys().sort();
  }

  function bodyText(): string {
    return el.textContent ?? '';
  }

  function failWith(request: TestRequest, status: number, body: string | object | null, headers: Record<string, string> = {}): void {
    request.flush(body, { status, statusText: 'Error', headers });
  }

  // ---- loading and data ----

  it('CM-1: sends one request for page 1 without filters or pageSize on load and shows the loading status', async () => {
    const request = await load();

    expect(request.request.urlWithParams).toBe('/api/orders?page=1');
    expect(request.request.params.has('pageSize')).toBe(false);
    expect(statusText()).toBe('Loading orders...');
    request.flush(pageOf([]));
  });

  it('CM-2: renders a row per order in the order the API returns them', async () => {
    await loaded([
      order('1', 'Older first', { createdAt: '2026-01-01T00:00:00Z' }),
      order('2', 'Newer second', { createdAt: '2026-03-01T00:00:00Z' }),
      order('3', 'Middle third', { createdAt: '2026-02-01T00:00:00Z' }),
    ]);

    const names = [...el.querySelectorAll('tbody tr td:first-child')].map((c) => c.textContent);
    expect(names).toEqual(['Older first', 'Newer second', 'Middle third']);
  });

  it('CM-3: offers the three labelled filters, status options with lowercase values, and no amount, sort or cancelled control', async () => {
    await loaded();

    const labels = [...el.querySelectorAll('label')].map((l) => l.textContent?.trim());
    expect(labels).toEqual(['Customer name', 'Status', 'Created from (UTC date)', 'Created to (UTC date)']);
    const status = control('Status');
    expect([...status.options].map((o) => [o.value, o.textContent?.trim()])).toEqual([
      ['', 'All statuses'], ['draft', 'Draft'], ['placed', 'Placed'], ['paid', 'Paid'], ['shipped', 'Shipped'], ['closed', 'Closed'],
    ]);
    expect(el.querySelectorAll('input, select').length).toBe(4);
    expect(bodyText().toLowerCase()).not.toMatch(/amount|sort|cancelled/);
  });

  it('CM-4: typing or changing a control sends nothing', async () => {
    await loaded();

    await type('Customer name', 'acme');
    await type('Status', 'paid');
    await type('Created from (UTC date)', '2026-11-01');
    await type('Created to (UTC date)', '2026-11-30');

    http.expectNone(() => true);
  });

  it('CM-5: Search orders and form.requestSubmit() each send one request with page 1 and only the non-blank values', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await type('Status', 'paid');

    await click(button(SEARCH));
    const byButton = sent();
    expect(byButton.request.urlWithParams).toBe('/api/orders?page=1&customerName=acme&status=paid');
    byButton.flush(pageOf([order('1')]));
    await settle();

    const form = must(el.querySelector('form'), 'form');
    form.requestSubmit();
    await settle();
    const bySubmit = sent();
    expect(requestNames(bySubmit)).toEqual(['customerName', 'page', 'status']);
    bySubmit.flush(pageOf([order('1')]));
    await settle();

    // jsdom has no implicit submission on Enter: assert its precondition, a submit button and the inputs in one form (OD-036).
    expect(control('Customer name').form).toBe(form);
    expect(control('Created from (UTC date)').form).toBe(form);
    expect(must(form.querySelector<HTMLButtonElement>('button[type="submit"]'), 'submit button').form).toBe(form);
  });

  it('CM-6: shows customer, currency with a grouped two-decimal total, capitalised status and the UTC created time', async () => {
    await loaded([
      order('1', 'Acme Ltd', { totalAmount: 1250, status: 'paid', createdAt: '2026-11-28T23:30:00.123456+00:00' }),
      order('2', 'Beta Ltd', { totalAmount: 5.5, currency: 'JPY', status: 'closed', createdAt: '2026-11-28T23:30:00Z' }),
    ]);

    const rows = [...el.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent?.trim()));
    expect(rows).toEqual([
      ['Acme Ltd', 'EUR\u00A01,250.00', 'Paid', '2026-11-28 23:30'],
      ['Beta Ltd', 'JPY\u00A05.50', 'Closed', '2026-11-28 23:30'],
    ]);
    const times = [...el.querySelectorAll('time')].map((t) => t.getAttribute('datetime'));
    expect(times).toEqual(['2026-11-28T23:30:00.123456+00:00', '2026-11-28T23:30:00Z']);
    expect([...el.querySelectorAll('th')].map((h) => h.textContent?.trim())).toEqual(['Customer', 'Total', 'Status', 'Created (UTC)']);
  });

  it('VS-001 criterion 32: a page with an item without a string currency gives the failed state and no rows', async () => {
    const request = await load();

    request.flush(pageOf([order('1'), { ...order('2'), currency: undefined } as unknown as OrderResponse]));
    await settle();

    expect(alertText()).toContain(FAILED_TEXT);
    expect(el.querySelector('tbody tr')).toBeNull();
  });

  it('CM-7: renders markup in a customer name and in a 400 message as text', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    await loaded([order('1', hostile)]);
    expect(el.querySelector('img')).toBeNull();
    expect(bodyText()).toContain(hostile);

    await type('Customer name', 'x');
    await click(button(SEARCH));
    failWith(sent(), 400, { errors: { customerName: [hostile] } });
    await settle();

    expect(el.querySelector('img')).toBeNull();
    expect(must(el.querySelector('#customerName-error'), 'error').textContent).toBe(hostile);
  });

  it('CM-8: shows the count and position, with the filtered and singular variants', async () => {
    await loaded([order('1')], 1234);
    expect(statusText()).toBe('1,234 orders. Page 1 of 62.');

    await type('Customer name', 'acme');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')], 1234));
    await settle();
    expect(statusText()).toBe('1,234 orders match the filters. Page 1 of 62.');

    await click(button(SEARCH));
    sent().flush(pageOf([order('1')], 1));
    await settle();
    expect(statusText()).toBe('1 order matches the filters. Page 1 of 1.');

    await click(button(CLEAR));
    sent().flush(pageOf([order('1')], 1));
    await settle();
    expect(statusText()).toBe('1 order. Page 1 of 1.');
  });

  it('CM-9: keeps rows with aria-busy while another request runs, cancels the older request and shows only the newest', async () => {
    await loaded([order('1', 'Shown before')]);

    await type('Customer name', 'first');
    await click(button(SEARCH));
    const older = sent();
    expect(must(el.querySelector('[role="region"]'), 'region').getAttribute('aria-busy')).toBe('true');
    expect(bodyText()).toContain('Shown before');
    expect(statusText()).toBe('Loading orders...');

    await type('Customer name', 'second');
    await click(button(SEARCH));
    const newer = sent();

    expect(older.cancelled).toBe(true);
    newer.flush(pageOf([order('2', 'Newest answer')]));
    await settle();
    expect(bodyText()).toContain('Newest answer');
    expect(bodyText()).not.toContain('Shown before');
    expect(must(el.querySelector('[role="region"]'), 'region').hasAttribute('aria-busy')).toBe(false);
  });

  // ---- empty states ----

  it('CM-10: renders No orders yet. when the API returns no orders without a filter', async () => {
    await loaded([]);

    expect(statusText()).toBe('No orders yet.');
    expect(el.querySelector('table')).toBeNull();
  });

  it('CM-11: a filtered empty state says no orders match, gives a hint and Clear filters, not No orders yet.', async () => {
    await loaded();
    await type('Customer name', 'nobody');
    await click(button(SEARCH));
    sent().flush(pageOf([]));
    await settle();

    expect(statusText()).toBe('No orders match these filters.');
    expect(bodyText()).toContain('Check the customer name, or widen the date range.');
    expect(buttons(CLEAR).length).toBeGreaterThan(0);
    expect(bodyText()).not.toContain('No orders yet.');
  });

  // ---- 400 ----

  it.each([
    ['customerName', 'Customer name', 'acme'],
    ['status', 'Status', 'paid'],
    ['createdFrom', 'Created from (UTC date)', '2026-11-30'],
    ['createdTo', 'Created to (UTC date)', '2026-11-01'],
  ])('CM-12: a field-level 400 on %s marks the field, focuses it, keeps the values and hides the rows', async (key, label, value) => {
    await loaded([order('1')], 100);
    await type(label, value);
    await click(button(SEARCH));
    const message = `${key} was rejected by the server.`;

    failWith(sent(), 400, { title: 'One or more validation errors occurred.', errors: { [key]: [message] } });
    await settle();

    const field = control(label);
    expect(must(el.querySelector(`#${key}-error`), 'field error').textContent).toBe(message);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(`${key}-error`);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe(value);
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelector('nav')).toBeNull();
    expect(statusText()).toBe('');
    expect(alertText()).toContain(FIELDS_SUMMARY);
  });

  it('CM-13: an alert-level 400 shows its text in the alert, keeps the rows and page, and offers no Try again', async () => {
    await loaded([order('1', 'Kept row')], 100);
    await click(button('Next'));
    sent().flush(pageOf([order('2', 'Kept row')], 100, 2));
    await settle();
    expect(statusText()).toBe('100 orders. Page 2 of 5.');

    await click(button('Next'));
    failWith(sent(), 400, { errors: { page: ['page must be at most 1000.'] } });
    await settle();

    expect(alertText()).toContain('page must be at most 1000.');
    expect(bodyText()).toContain('Kept row');
    expect(bodyText()).toContain('Page 2 of 5');
    expect(buttons(TRY_AGAIN).length).toBe(0);

    await click(button('Next'));
    failWith(sent(), 400, { title: 'Bad Request' });
    await settle();

    expect(alertText()).toContain(FAILED_TEXT);
    expect(buttons(TRY_AGAIN).length).toBe(0);
    expect(bodyText()).toContain('Page 2 of 5');
  });

  it('CM-14: a mixed 400 shows the field message and, after the summary, the other message', async () => {
    await loaded();
    await type('Customer name', 'x');
    await click(button(SEARCH));

    failWith(sent(), 400, { errors: { page: ['page must be at most 1000.'], customerName: ['customerName must be at most 200 characters.'] } });
    await settle();

    expect(must(el.querySelector('#customerName-error'), 'field error').textContent).toBe('customerName must be at most 200 characters.');
    const paragraphs = [...must(el.querySelector('[role="alert"]'), 'alert').querySelectorAll('p')].map((p) => p.textContent);
    expect(paragraphs).toEqual([FIELDS_SUMMARY, 'page must be at most 1000.']);
  });

  // ---- 429, 503, 401, 403, other ----

  it.each([
    ['7', 'Too many requests were made. Wait 7 seconds, then try again.'],
    ['1', 'Too many requests were made. Wait 1 second, then try again.'],
    [undefined, 'Too many requests were made. Wait a moment, then try again.'],
  ])('CM-15: a 429 with Retry-After %j says the wait, offers Try again, retries nothing and keeps the filters', async (header, text) => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));

    failWith(sent(), 429, { title: 'Too many requests.' }, header === undefined ? {} : { 'Retry-After': header });
    await settle();

    expect(alertText()).toContain(text);
    expect(buttons(TRY_AGAIN).length).toBe(1);
    expect(control('Customer name').value).toBe('acme');
    http.expectNone(() => true);
  });

  it.each([
    ['5', 'The service is temporarily unavailable. Wait 5 seconds, then try again.'],
    [undefined, 'The service is temporarily unavailable. Wait a moment, then try again.'],
  ])('CM-16: a 503 with Retry-After %j says the wait, offers Try again, retries nothing and hides the server detail', async (header, text) => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));

    failWith(sent(), 503, { detail: 'secret internal detail' }, header === undefined ? {} : { 'Retry-After': header });
    await settle();

    expect(alertText()).toContain(text);
    expect(buttons(TRY_AGAIN).length).toBe(1);
    expect(control('Customer name').value).toBe('acme');
    expect(bodyText()).not.toContain('secret internal detail');
    http.expectNone(() => true);
  });

  it('CM-17: a 401 says the user is not signed in, with no rows, no action and no further request', async () => {
    (await load()).flush('<html>login</html>', { status: 401, statusText: 'Unauthorized' });
    await settle();

    expect(alertText()).toContain('You are not signed in, so orders cannot be shown.');
    expect(el.querySelector('table')).toBeNull();
    expect(must(el.querySelector('[role="alert"]'), 'alert').querySelectorAll('button').length).toBe(0);
    http.expectNone(() => true);
  });

  it('CM-18: a 403 says the user may not see orders, with no rows and no action', async () => {
    failWith(await load(), 403, null);
    await settle();

    expect(alertText()).toContain('You do not have permission to see orders.');
    expect(el.querySelector('table')).toBeNull();
    expect(must(el.querySelector('[role="alert"]'), 'alert').querySelectorAll('button').length).toBe(0);
  });

  it.each([
    ['a 500 with a text body', (r: TestRequest) => failWith(r, 500, 'server secret text')],
    ['a network error', (r: TestRequest) => r.error(new ProgressEvent('error'))],
    ['a 200 with an HTML string', (r: TestRequest) => r.flush('<html>not a page</html>')],
  ])('CM-19: %s shows only the screen text and Try again', async (_name, answer) => {
    const consoleError = vi.spyOn(console, 'error');
    answer(await load());
    await settle();

    expect(alertText()).toContain(FAILED_TEXT);
    expect(buttons(TRY_AGAIN).length).toBe(1);
    expect(bodyText()).not.toContain('server secret text');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('CM-20: Try again after a 429 on new filters re-sends the same query once, shows loading and focuses Results', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    failWith(sent(), 429, null);
    await settle();

    await click(button(TRY_AGAIN));

    const retry = sent();
    expect(retry.request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
    expect(statusText()).toBe('Loading orders...');
    expect(document.activeElement).toBe(must(el.querySelector('h2'), 'results heading'));
    retry.flush(pageOf([order('1')]));
  });

  // ---- paging ----

  it('CM-21: shows the position, disables Previous on page 1 and Next on the last page with aria-disabled, and pages by one', async () => {
    await loaded([order('1')], 100);
    expect(bodyText()).toContain('Page 1 of 5');
    expect(button('Previous').getAttribute('aria-disabled')).toBe('true');
    await click(button('Previous'));
    http.expectNone(() => true);

    await click(button('Next'));
    const forward = sent();
    expect(forward.request.params.get('page')).toBe('2');
    forward.flush(pageOf([order('2')], 100, 2));
    await settle();
    expect(bodyText()).toContain('Page 2 of 5');
    expect(button('Previous').hasAttribute('aria-disabled')).toBe(false);

    await click(button('Previous'));
    expect(sent().request.params.get('page')).toBe('1');
  });

  it('CM-21: on the last page Next has aria-disabled, keeps focus and sends nothing', async () => {
    await loaded([order('5')], 100, 5);
    const next = button('Next');
    next.focus();

    await click(next);

    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(next);
    http.expectNone(() => true);
    await click(button('Previous'));
    expect(sent().request.params.get('page')).toBe('4');
  });

  it('CM-22: Next after an unsubmitted edit sends the filters of the page shown, not the edit', async () => {
    await loaded([order('1')], 100);
    await type('Customer name', 'typed but not submitted');

    await click(button('Next'));

    const request = sent();
    expect(request.request.urlWithParams).toBe('/api/orders?page=2');
  });

  it('CM-23: a page past the end says so and Go to page 1 re-sends the shown filters at page 1 and focuses Results', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    sent().flush(pageOf([], 100, 7));
    await settle();
    expect(statusText()).toBe('There are no orders on this page.');

    await click(button('Go to page 1'));

    const request = sent();
    expect(request.request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
    expect(document.activeElement).toBe(must(el.querySelector('h2'), 'results heading'));
    request.flush(pageOf([order('1')]));
  });

  it('CM-24: a submit from page 3 sends page 1 and the submitted filters', async () => {
    await loaded([order('3')], 100, 3);
    await type('Customer name', 'acme');

    await click(button(SEARCH));

    expect(sent().request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
  });

  it('CM-25: Clear filters shows only while a filter is typed or applied, blanks the controls, sends page 1 only and focuses Customer name', async () => {
    await loaded();
    expect(buttons(CLEAR).length).toBe(0);

    await type('Customer name', 'acme');
    expect(buttons(CLEAR).length).toBe(1);
    await type('Customer name', '');
    expect(buttons(CLEAR).length).toBe(0);

    await type('Customer name', 'acme');
    await type('Status', 'paid');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();
    await type('Customer name', '');
    await type('Status', '');
    expect(buttons(CLEAR).length).toBe(1); // a filter is still applied

    await click(button(CLEAR));

    const request = sent();
    expect(request.request.urlWithParams).toBe('/api/orders?page=1');
    expect(control('Customer name').value).toBe('');
    expect(control('Status').value).toBe('');
    expect(document.activeElement).toBe(control('Customer name'));
    request.flush(pageOf([order('1')]));
  });

  // ---- privacy, structure, hints ----

  /** Spies on every place a typed name could leak to; the returned function asserts that none was written. */
  function watchPrivacySinks(): () => void {
    const href = location.href;
    const cookie = document.cookie;
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const pushState = vi.spyOn(history, 'pushState');
    const replaceState = vi.spyOn(history, 'replaceState');
    const consoles = (Object.keys(console) as (keyof Console)[])
      .filter((method) => typeof console[method] === 'function')
      .map((method) => vi.spyOn(console, method as 'log'));
    return () => {
      expect(location.href).toBe(href);
      expect(document.cookie).toBe(cookie);
      expect(setItem).not.toHaveBeenCalled();
      expect(pushState).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
      expect(consoles.length).toBeGreaterThan(0);
      consoles.forEach((spy) => expect(spy).not.toHaveBeenCalled());
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    };
  }

  it('CM-26: a name search writes nothing to the URL, storage, cookies, history or console', async () => {
    const expectNothingWritten = watchPrivacySinks();
    await loaded();

    await type('Customer name', 'Secret Person');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1', 'Secret Person')]));
    await settle();

    expectNothingWritten();
    expect(control('Customer name').getAttribute('autocomplete')).toBe('off');
    expect(control('Customer name').getAttribute('spellcheck')).toBe('false');
  });

  it.each([
    ['a field-level 400', (r: TestRequest) => failWith(r, 400, { errors: { customerName: ['customerName is bad.'] } })],
    ['an alert-level 400', (r: TestRequest) => failWith(r, 400, { errors: { page: ['page must be at most 1000.'] } })],
    ['a 429', (r: TestRequest) => failWith(r, 429, null, { 'Retry-After': '7' })],
    ['a 500', (r: TestRequest) => failWith(r, 500, 'server secret text')],
    ['status 0 (network error)', (r: TestRequest) => r.error(new ProgressEvent('error'))],
  ])('CM-39: a name search answered with %s writes nothing to the URL, storage, cookies, history or console (SEC INFO-2)', async (_name, answer) => {
    const expectNothingWritten = watchPrivacySinks();
    await loaded();
    await type('Customer name', 'Secret Person');
    await click(button(SEARCH));

    answer(sent());
    await settle();

    expect(must(el.querySelector('[role="alert"]'), 'alert').textContent?.trim()).not.toBe('');
    expectNothingWritten();
  });

  it('CM-27: status and alert containers exist from first render and stay; landmarks, names and headings are in place', async () => {
    fixture.detectChanges();
    const status = must(el.querySelector('[role="status"]'), 'status');
    const alert = must(el.querySelector('[role="alert"]'), 'alert');
    const first = http.expectOne((r) => r.url === '/api/orders');

    first.flush(pageOf([order('1')], 100));
    await settle();
    expect(el.querySelector('[role="status"]')).toBe(status);
    expect(el.querySelector('[role="alert"]')).toBe(alert);

    const form = must(el.querySelector('form'), 'form');
    expect(form.getAttribute('role')).toBe('search');
    expect(form.getAttribute('aria-label')).toBe('Filter orders');
    expect(form.hasAttribute('action')).toBe(false);
    expect(form.hasAttribute('method')).toBe(false);
    const caption = must(el.querySelector('caption'), 'caption');
    expect(caption.textContent).toBe('Orders, newest first');
    const region = must(el.querySelector('[role="region"]'), 'region');
    expect(region.getAttribute('aria-labelledby')).toBe(caption.id);
    expect(region.getAttribute('tabindex')).toBe('0');
    expect([...el.querySelectorAll('th')].every((th) => th.getAttribute('scope') === 'col')).toBe(true);
    const heading = must(el.querySelector('h2'), 'heading');
    expect(heading.textContent).toBe('Results');
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(must(el.querySelector('nav'), 'paging nav').getAttribute('aria-label')).toBe('Pages');
    expect(el.querySelectorAll('a, [role="button"]').length).toBe(0);

    await click(button('Next'));
    failWith(sent(), 500, 'boom');
    await settle();
    expect(el.querySelector('[role="status"]')).toBe(status);
    expect(el.querySelector('[role="alert"]')).toBe(alert);
  });

  it('CM-28: the not-applied hint shows after an edit and not after a submit', async () => {
    await loaded();
    expect(bodyText()).not.toContain(NOT_APPLIED);

    await type('Customer name', 'acme');
    expect(bodyText()).toContain(NOT_APPLIED);

    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  // ---- incomplete date ----

  function flagBadInput(label: string): HTMLInputElement {
    const input = control(label);
    // jsdom has no validity.badInput; the real browser behaviour is deferred (OD-036).
    Object.defineProperty(input, 'validity', { value: { badInput: true }, configurable: true });
    return input;
  }

  it('CM-29: a date input with badInput stops the search, links the message, shows the summary and takes focus', async () => {
    await loaded();
    const input = flagBadInput('Created from (UTC date)');

    await click(button(SEARCH));

    http.expectNone(() => true);
    expect(must(el.querySelector('#createdFrom-error'), 'field error').textContent).toBe(INCOMPLETE_DATE);
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain('createdFrom-error');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(alertText()).toContain(FIELDS_SUMMARY);
    expect(document.activeElement).toBe(input);
  });

  it('CM-30: when the focused Next disappears with a 429, focus moves to Results, not body', async () => {
    await loaded([order('1')], 100);
    button('Next').focus();
    await click(button('Next'));

    failWith(sent(), 429, null);
    await settle();

    expect(document.activeElement).toBe(must(el.querySelector('h2'), 'results heading'));
    expect(document.activeElement).not.toBe(document.body);
  });

  it('CM-31: the hint stays hidden after a field-level 400 until the next successful submit', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    failWith(sent(), 400, { errors: { customerName: ['customerName is bad.'] } });
    await settle();

    await type('Customer name', 'acme2');
    expect(bodyText()).not.toContain(NOT_APPLIED);
    await type('Customer name', 'acme3');
    expect(bodyText()).not.toContain(NOT_APPLIED);

    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();
    await type('Customer name', 'other');
    expect(bodyText()).toContain(NOT_APPLIED);
  });

  // ---- races and fallbacks ----

  it('CM-32: Next during a loading submit cancels the submit and requests the shown filters at the next page', async () => {
    await loaded();
    await type('Customer name', 'A');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1', 'A one')], 100));
    await settle();
    await type('Customer name', 'B');
    await click(button(SEARCH));
    const submitB = sent();

    await click(button('Next'));

    expect(submitB.cancelled).toBe(true);
    const pageTwo = sent();
    expect(pageTwo.request.urlWithParams).toBe('/api/orders?page=2&customerName=A');
    pageTwo.flush(pageOf([order('2', 'A two')], 100, 2));
    await settle();
    expect(statusText()).toBe('100 orders match the filters. Page 2 of 5.');
    expect(bodyText()).toContain('A two');
  });

  it('CM-33: Try again after a 429 on Next re-sends the shown filters at the requested page', async () => {
    await loaded();
    await type('Customer name', 'A');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')], 100));
    await settle();
    await click(button('Next'));
    failWith(sent(), 429, null);
    await settle();

    await click(button(TRY_AGAIN));

    const retry = sent();
    expect(retry.request.urlWithParams).toBe('/api/orders?page=2&customerName=A');
    retry.flush(pageOf([order('2')], 100, 2));
  });

  it('CM-34: a field-level 400 on filter B falls back to the shown filtered query A, so Clear filters stays after the edit is cleared', async () => {
    await loaded();
    await type('Customer name', 'A');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1', 'A one')]));
    await settle();
    await type('Customer name', 'B');
    await click(button(SEARCH));
    failWith(sent(), 400, { errors: { customerName: ['customerName is bad.'] } });
    await settle();

    // `applied` is a private member; bracket access is the TypeScript escape hatch for reading it in a test.
    expect(fixture.componentInstance['applied']()).toEqual({ page: 1, ...NO_FILTERS, customerName: 'A' });
    expect(buttons(CLEAR).length).toBe(1);
    await type('Customer name', '');
    expect(buttons(CLEAR).length).toBe(1); // filter A is still applied
  });

  it('CM-37: an alert-level 400 on filter B keeps the shown query A applied, so the not-applied hint shows over A rows (WA-13)', async () => {
    await loaded();
    await type('Customer name', 'A');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1', 'A one')]));
    await settle();
    await type('Customer name', 'B');
    await click(button(SEARCH));
    expect(bodyText()).not.toContain(NOT_APPLIED);

    failWith(sent(), 400, { errors: { page: ['page must be at most 1000.'] } });
    await settle();

    expect(alertText()).toContain('page must be at most 1000.');
    expect(bodyText()).toContain('A one');
    expect(bodyText()).toContain(NOT_APPLIED);
    expect(fixture.componentInstance['applied']()).toEqual({ page: 1, ...NO_FILTERS, customerName: 'A' });
    await type('Customer name', 'A');
    expect(bodyText()).not.toContain(NOT_APPLIED); // typed equals the applied A again
  });

  it('CM-38: when the focused Next disappears because the answer is a page past the end, focus moves to Results, not body (UX-4)', async () => {
    await loaded([order('1')], 100);
    button('Next').focus();
    await click(button('Next'));
    expect(document.activeElement).toBe(button('Next'));

    sent().flush(pageOf([], 100, 2));
    await settle();

    expect(statusText()).toBe('There are no orders on this page.');
    expect(buttons('Next').length).toBe(0);
    expect(document.activeElement).toBe(must(el.querySelector('h2'), 'results heading'));
    expect(document.activeElement).not.toBe(document.body);
  });

  it('CM-35: a name the URL encoder rejects shows the failure text without a request, and the next search works', async () => {
    await loaded();
    await type('Customer name', '\uD800');

    await click(button(SEARCH));

    expect(alertText()).toContain(FAILED_TEXT);
    http.expectNone(() => true);

    await type('Customer name', 'valid');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1', 'Valid Co')]));
    await settle();
    expect(bodyText()).toContain('Valid Co');
  });

  it('CM-36: badInput while a request is in flight cancels it, stops loading and sends nothing', async () => {
    const inFlight = await load();
    expect(statusText()).toBe('Loading orders...');
    flagBadInput('Created to (UTC date)');

    await click(button(SEARCH));

    expect(inFlight.cancelled).toBe(true);
    expect(statusText()).toBe('');
    http.expectNone(() => true);
    expect(must(el.querySelector('#createdTo-error'), 'field error').textContent).toBe(INCOMPLETE_DATE);
    expect(alertText()).toContain(FIELDS_SUMMARY);
  });

  // ---- refresh() and filtersApplied (VS-001 R4, criteria 54 and 60) ----

  it('RF-1: refresh() sends page 1 with the applied filters, not the typed ones, from a later page', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')], 100));
    await settle();
    await click(button('Next'));
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();
    await type('Customer name', 'typed but not submitted');
    await type('Status', 'paid');

    fixture.componentInstance.refresh();
    await settle();

    const request = sent();
    expect(request.request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
    expect(statusText()).toBe('Loading orders...');
    request.flush(pageOf([order('9', 'Fresh row')], 1));
    await settle();
    expect(bodyText()).toContain('Fresh row');
    expect(control('Customer name').value).toBe('typed but not submitted');
    expect(bodyText()).toContain(NOT_APPLIED);
  });

  it('RF-2: refresh() with no filter sends page 1 only', async () => {
    await loaded([order('1')], 100);
    await click(button('Next'));
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();

    fixture.componentInstance.refresh();
    await settle();

    expect(sent().request.urlWithParams).toBe('/api/orders?page=1');
  });

  it('RF-3: refresh() supersedes a request in flight: the older one is cancelled and only the newer answer is shown', async () => {
    await loaded();
    await type('Customer name', 'first');
    await click(button(SEARCH));
    const older = sent();

    fixture.componentInstance.refresh();
    await settle();

    expect(older.cancelled).toBe(true);
    const newer = sent();
    expect(newer.request.urlWithParams).toBe('/api/orders?page=1&customerName=first');
    newer.flush(pageOf([order('2', 'Newest answer')]));
    await settle();
    expect(bodyText()).toContain('Newest answer');
  });

  it('RF-4: a refresh() that fails shows the list\'s own error with Try again, which re-sends the same query', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();

    fixture.componentInstance.refresh();
    await settle();
    failWith(sent(), 500, 'server secret text');
    await settle();

    expect(alertText()).toContain(FAILED_TEXT);
    expect(buttons(TRY_AGAIN).length).toBe(1);
    await click(button(TRY_AGAIN));
    expect(sent().request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
  });

  it('RF-5: filtersApplied follows the applied query: not the typed one, true after a filtered search, false after Clear filters', async () => {
    await loaded();
    expect(fixture.componentInstance.filtersApplied()).toBe(false);

    await type('Customer name', 'acme');
    expect(fixture.componentInstance.filtersApplied()).toBe(false);

    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();
    expect(fixture.componentInstance.filtersApplied()).toBe(true);

    await type('Customer name', '');
    expect(fixture.componentInstance.filtersApplied()).toBe(true);

    await click(button(CLEAR));
    sent().flush(pageOf([order('1')]));
    await settle();
    expect(fixture.componentInstance.filtersApplied()).toBe(false);
  });

  it('RF-6: filtersApplied falls back to the shown query after a field-level 400 on new filters', async () => {
    await loaded();
    await type('Customer name', 'A');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();
    await type('Customer name', '');
    await type('Status', 'paid');
    await click(button(SEARCH));
    failWith(sent(), 400, { errors: { status: ['status is bad.'] } });
    await settle();

    expect(fixture.componentInstance.filtersApplied()).toBe(true);
    expect(fixture.componentInstance['applied']()).toEqual({ page: 1, ...NO_FILTERS, customerName: 'A' });
  });

  // ---- refresh() and focus (RD-2, QG-1) ----

  function resultsHeading(): HTMLElement {
    return must(el.querySelector('h2'), 'results heading');
  }

  it('RF-7: refresh() while Try again has focus moves focus to Results, not the body', async () => {
    await loaded();
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    failWith(sent(), 500, 'boom');
    await settle();
    button(TRY_AGAIN).focus();
    expect(document.activeElement).toBe(button(TRY_AGAIN));

    fixture.componentInstance.refresh();
    await settle();

    expect(buttons(TRY_AGAIN).length).toBe(0);
    expect(document.activeElement).toBe(resultsHeading());
    sent().flush(pageOf([order('1')]));
  });

  it.each([
    ['Clear filters in the empty box', 'nobody', (): HTMLButtonElement => must(el.querySelector<HTMLButtonElement>('.empty-box button'), 'empty-box button'), pageOf([])],
    ['Go to page 1 in the past-the-end box', 'acme', (): HTMLButtonElement => button('Go to page 1'), pageOf([], 100, 7)],
  ])('RF-8: refresh() while %s has focus moves focus to Results, not the body', async (_name, typed, target, answerPage) => {
    await loaded();
    await type('Customer name', typed);
    await click(button(SEARCH));
    sent().flush(answerPage);
    await settle();
    target().focus();
    expect(document.activeElement).toBe(target());

    fixture.componentInstance.refresh();
    await settle();

    expect(el.querySelector('.empty-box')).toBeNull();
    expect(document.activeElement).toBe(resultsHeading());
    sent().flush(pageOf([order('1')]));
  });

  it('RF-9: refresh() does not take focus from outside the list, from a control that stays, or from nothing', async () => {
    await loaded([order('1')], 100);
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    try {
      outside.focus();
      fixture.componentInstance.refresh();
      await settle();
      expect(document.activeElement).toBe(outside);
      sent().flush(pageOf([order('1')], 100));
      await settle();

      button('Next').focus();
      fixture.componentInstance.refresh();
      await settle();
      expect(document.activeElement).toBe(button('Next'));
      sent().flush(pageOf([order('1')], 100));
      await settle();

      (document.activeElement as HTMLElement | null)?.blur();
      fixture.componentInstance.refresh();
      await settle();
      expect(document.activeElement).toBe(document.body);
      sent().flush(pageOf([order('1')], 100));
    } finally {
      outside.remove();
    }
  });

  // ---- refresh() and an incomplete date (RD-1, QG-2, BQ-030) ----

  /** Sets what the date input reports: jsdom has no validity.badInput, so a test defines it (OD-036), then fires the input event a browser fires. */
  async function setBadInput(label: string, badInput: boolean): Promise<void> {
    const input = control(label);
    Object.defineProperty(input, 'validity', { value: { badInput }, configurable: true });
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  async function refreshAndAnswer(totalCount = 1): Promise<void> {
    fixture.componentInstance.refresh();
    await settle();
    sent().flush(pageOf([order('1')], totalCount));
    await settle();
  }

  const FROM = 'Created from (UTC date)';

  it('RF-10: after the incomplete-date error, refresh() reloads, clears the alert and the mark, and shows the not-applied hint while the date stays incomplete', async () => {
    await loaded();
    flagBadInput(FROM);
    await click(button(SEARCH));
    expect(alertText()).toContain(FIELDS_SUMMARY);
    expect(bodyText()).not.toContain(NOT_APPLIED);

    await refreshAndAnswer();

    expect(alertText().trim()).toBe('');
    expect(el.querySelector('#createdFrom-error')).toBeNull();
    expect(control(FROM).hasAttribute('aria-invalid')).toBe(false);
    expect(bodyText()).toContain(NOT_APPLIED);
  });

  it('RF-11: the kept hint goes away when the date is cleared, when it is completed and searched, and on Clear filters', async () => {
    await loaded();
    flagBadInput(FROM);
    await click(button(SEARCH));
    await refreshAndAnswer();
    expect(bodyText()).toContain(NOT_APPLIED);

    // Emptied by keyboard, as Chromium does it: badInput turns false, the value stays '', and no input or change event fires,
    // so the hint stays until the input loses focus (a blur does fire).
    Object.defineProperty(control(FROM), 'validity', { value: { badInput: false }, configurable: true });
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);
    control(FROM).dispatchEvent(new FocusEvent('blur'));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);

    // completed and searched
    await setBadInput(FROM, true);
    await refreshAndAnswer();
    expect(bodyText()).toContain(NOT_APPLIED);
    await setBadInput(FROM, false);
    await type(FROM, '2026-11-01');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')]));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);

    // Clear filters
    await setBadInput(FROM, true);
    await refreshAndAnswer();
    expect(bodyText()).toContain(NOT_APPLIED);
    await click(button(CLEAR));
    sent().flush(pageOf([order('1')]));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  it('RF-11b: a blur keeps the hint while the date is still incomplete, and the other date input does the same recheck', async () => {
    await loaded();
    flagBadInput(FROM);
    await click(button(SEARCH));
    await refreshAndAnswer();

    control(FROM).dispatchEvent(new FocusEvent('blur'));
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);

    Object.defineProperty(control(FROM), 'validity', { value: { badInput: false }, configurable: true });
    control('Created to (UTC date)').dispatchEvent(new FocusEvent('blur')); // the other date input's blur reads both dates
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  it('RF-11c: a blur never shows the hint by itself, when no refresh kept it', async () => {
    await loaded();
    flagBadInput(FROM);

    control(FROM).dispatchEvent(new FocusEvent('blur'));
    await settle();

    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  /** Refreshes with an incomplete date flagged, and answers with a page of 100 orders so that paging is offered. */
  async function refreshedWithIncompleteDate(): Promise<void> {
    await loaded([order('1')], 100);
    flagBadInput(FROM);
    await click(button(SEARCH));
    fixture.componentInstance.refresh();
    await settle();
    sent().flush(pageOf([order('1')], 100));
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);
  }

  it('RF-14: after a refresh with an incomplete date, Next, Previous and Go to page 1 keep the hint, because their rows still ignore the date', async () => {
    await refreshedWithIncompleteDate();

    await click(button('Next'));
    expect(bodyText()).toContain(NOT_APPLIED); // while the page loads
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);

    await click(button('Previous'));
    sent().flush(pageOf([order('1')], 100));
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);

    await click(button('Next'));
    sent().flush(pageOf([], 100, 7)); // a page past the end
    await settle();
    await click(button('Go to page 1'));
    sent().flush(pageOf([order('1')], 100));
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);
  });

  it('RF-15: after a refresh with an incomplete date, a 503 and Try again keep the hint', async () => {
    await refreshedWithIncompleteDate();
    await click(button('Next'));

    failWith(sent(), 503, null);
    await settle();
    expect(buttons(TRY_AGAIN).length).toBe(1);
    expect(bodyText()).toContain(NOT_APPLIED);

    await click(button(TRY_AGAIN));
    expect(bodyText()).toContain(NOT_APPLIED);
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();
    expect(bodyText()).toContain(NOT_APPLIED);
  });

  it('RF-16: Clear filters still removes the kept hint while the date input still reports badInput, and a later page shows none', async () => {
    await loaded([order('1')], 100);
    await type('Customer name', 'acme');
    await click(button(SEARCH));
    sent().flush(pageOf([order('1')], 100));
    await settle();
    flagBadInput(FROM);
    await click(button(SEARCH));
    await refreshAndAnswer(100);
    expect(bodyText()).toContain(NOT_APPLIED);

    await click(button(CLEAR));
    sent().flush(pageOf([order('1')], 100));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);

    await click(button('Next'));
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  it('RF-17: a half-typed date with no refresh shows no hint when paging, and a page request ends the hint once the date is no longer incomplete', async () => {
    await loaded([order('1')], 100);
    await setBadInput(FROM, true);
    await click(button('Next'));
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);

    await refreshAndAnswer(100);
    expect(bodyText()).toContain(NOT_APPLIED);
    Object.defineProperty(control(FROM), 'validity', { value: { badInput: false }, configurable: true }); // emptied by keyboard: no event
    await click(button('Next'));
    sent().flush(pageOf([order('2')], 100, 2));
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  it('RF-12: refresh() with no incomplete date shows no hint, and an incomplete date typed with no refresh shows none (the list behaves as before)', async () => {
    await loaded();
    await setBadInput(FROM, true);
    expect(bodyText()).not.toContain(NOT_APPLIED);

    await setBadInput(FROM, false);
    await refreshAndAnswer();

    expect(bodyText()).not.toContain(NOT_APPLIED);
  });

  it('RF-13: after a server field-level 400, refresh() reloads the shown query, clears the alert and the mark, and shows the not-applied hint', async () => {
    await loaded();
    await type('Customer name', 'B');
    await click(button(SEARCH));
    failWith(sent(), 400, { errors: { customerName: ['customerName is bad.'] } });
    await settle();
    expect(bodyText()).not.toContain(NOT_APPLIED);

    fixture.componentInstance.refresh();
    await settle();
    const reload = sent();
    expect(reload.request.urlWithParams).toBe('/api/orders?page=1');
    reload.flush(pageOf([order('1')]));
    await settle();

    expect(alertText().trim()).toBe('');
    expect(el.querySelector('#customerName-error')).toBeNull();
    expect(control('Customer name').value).toBe('B');
    expect(bodyText()).toContain(NOT_APPLIED);
  });
});
