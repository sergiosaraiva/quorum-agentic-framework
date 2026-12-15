import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { throwError } from 'rxjs';
import { API_BASE_URL } from '../../core/api-config';
import { OrderResponse } from './models';
import { OrderCreateComponent } from './order-create.component';
import { OrdersApiService } from './orders-api.service';

const BASE = 'https://api.example.com/v1';
const ORDERS_URL = `${BASE}/orders`;
const NBSP = ' ';

const CREATE = 'Create order';
const NAME = 'Customer name';
const CURRENCY = 'Currency';
const TOTAL = 'Total';

// Exact microcopy (VS-001 S2b UX, "Microcopy" and "Client checks").
const SUBMITTING = 'Creating order...';
const FILTER_SENTENCE = 'Filters are applied, so the list may not show it. Clear filters to see all orders.';
const FIELDS_SUMMARY = 'The order was not created. Fix the marked fields and try again.';
const NOT_CREATED = 'The order was not created.';
const UNAUTHENTICATED = 'You are not signed in, so the order cannot be created.';
const FORBIDDEN = 'You do not have permission to create orders.';
const TOO_LARGE = 'The order was not created because the entries are too long. Shorten the customer name and try again.';
const UNKNOWN = 'It is not known whether the order was created. Check the list before you try again, so it is not created twice.';
const NAME_BLANK = 'Enter the customer name.';
const CURRENCY_BLANK = 'Enter the currency code.';
const TOTAL_BLANK = 'Enter the total.';
const TOTAL_SHAPE = 'Enter the total as a number with up to 2 decimals, such as 1250.00.';

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Not found: ${what}`);
  }
  return value;
}

function order(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return { id: '0190-1', customerName: 'Acme Ltd', totalAmount: 1250, currency: 'EUR', status: 'draft', createdAt: '2026-11-28T23:30:00Z', ...overrides };
}

describe('OrderCreateComponent', () => {
  let fixture: ComponentFixture<OrderCreateComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;
  let emitted: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: BASE }],
    });
    fixture = TestBed.createComponent(OrderCreateComponent);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;
    if (!el.isConnected) {
      document.body.appendChild(el); // focus assertions need a connected element
    }
    emitted = vi.fn<() => void>();
    fixture.componentInstance.created.subscribe(emitted);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    el.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'sendBeacon');
  });

  // ---- helpers ----

  async function settle(): Promise<void> {
    await fixture.whenStable();
  }

  function labelEl(label: string): HTMLLabelElement {
    return must(
      [...el.querySelectorAll('label')].find((l) => l.textContent?.trim() === label),
      `label ${label}`,
    );
  }

  function control(label: string): HTMLInputElement {
    return must(el.querySelector<HTMLInputElement>(`#${labelEl(label).htmlFor}`), `control ${label}`);
  }

  function form(): HTMLFormElement {
    return must(el.querySelector('form'), 'form');
  }

  function button(): HTMLButtonElement {
    return must(
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === CREATE),
      `button ${CREATE}`,
    );
  }

  function statusEl(): HTMLElement {
    return must(el.querySelector('[role="status"]'), 'status');
  }

  function alertEl(): HTMLElement {
    return must(el.querySelector('[role="alert"]'), 'alert');
  }

  function statusText(): string {
    return statusEl().textContent?.trim() ?? '';
  }

  function alertParagraphs(): string[] {
    return [...alertEl().querySelectorAll('p')].map((p) => p.textContent ?? '');
  }

  function errorText(id: string): string | null {
    return el.querySelector(`#${id}`)?.textContent ?? null;
  }

  async function type(label: string, value: string): Promise<void> {
    const input = control(label);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  async function fill(name = 'Acme Ltd', currency = 'EUR', total = '1250.00'): Promise<void> {
    await type(NAME, name);
    await type(CURRENCY, currency);
    await type(TOTAL, total);
  }

  /** One submit event, as Enter or the button gives it. */
  function submitEvent(): void {
    form().requestSubmit();
  }

  async function submit(): Promise<void> {
    submitEvent();
    await settle();
  }

  function post(): TestRequest {
    return http.expectOne((r) => r.method === 'POST' && r.url === ORDERS_URL);
  }

  function answer(request: TestRequest, status: number, body: string | object | null, headers: Record<string, string> = {}): void {
    request.flush(body, { status, statusText: 'Answer', headers });
  }

  /** Fills, submits and answers; leaves the outcome rendered. */
  async function submitAndAnswer(respond: (request: TestRequest) => void): Promise<void> {
    await fill();
    await submit();
    respond(post());
    await settle();
  }

  function values(): string[] {
    return [control(NAME).value, control(CURRENCY).value, control(TOTAL).value];
  }

  // ---- 51: structure ----

  it('CR-1 (51): a form landmark named New order offers Customer name, Currency and Total in that order, each label resolving to a new- id', () => {
    const heading = must(el.querySelector('h2'), 'heading');
    expect(heading.textContent).toBe('New order');
    const section = must(el.querySelector('section'), 'section');
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(form().getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.id.startsWith('new-')).toBe(true);

    const labels = [...el.querySelectorAll('label')];
    expect(labels.map((l) => l.textContent?.trim())).toEqual([NAME, CURRENCY, TOTAL]);
    expect(labels.map((l) => l.htmlFor)).toEqual(['new-customerName', 'new-currency', 'new-totalAmount']);
    expect([...el.querySelectorAll('input')].map((i) => i.id)).toEqual(['new-customerName', 'new-currency', 'new-totalAmount']);

    const ids = [...el.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith('new-'))).toBe(true);
    expect(form().hasAttribute('action')).toBe(false);
    expect(form().hasAttribute('method')).toBe(false);
    expect(el.querySelector('[required]')).toBeNull();
  });

  it('CR-2 (51): the currency is a free text input, empty at render, with no default, preselection, list or length limit', () => {
    const currency = control(CURRENCY);

    expect(currency.tagName).toBe('INPUT');
    expect(currency.type).toBe('text');
    expect(values()).toEqual(['', '', '']);
    for (const attribute of ['maxlength', 'placeholder', 'list', 'value', 'style']) {
      expect(currency.hasAttribute(attribute)).toBe(false);
    }
    expect(el.querySelector('datalist, select, textarea, option')).toBeNull();
    expect(currency.getAttribute('autocapitalize')).toBe('characters');
    for (const input of [control(NAME), control(TOTAL)]) {
      expect(input.hasAttribute('maxlength')).toBe(false);
      expect(input.hasAttribute('placeholder')).toBe(false);
    }
  });

  it('CR-47 (51): the component stylesheet sets no text-transform on the currency input, so a lower case entry is not shown in capitals', () => {
    const style = getComputedStyle(control(CURRENCY));

    // Control: the component stylesheet is applied in this setup (its min-height of 2.75rem computes to 44px), so the check below can fail.
    expect(style.minHeight).toBe('44px');
    // Computed style covers the component stylesheet (and any inline style). It does not cover src/styles.css: the unit-test
    // builder does not put the global styles into the jsdom document, so a rule there cannot be seen by this test.
    expect(['', 'none']).toContain(style.textTransform);
  });

  it('CR-3 (51): all three fields have autocomplete off, spellcheck false and aria-required; the total is a decimal text input, not a number input', () => {
    for (const input of [control(NAME), control(CURRENCY), control(TOTAL)]) {
      expect(input.getAttribute('autocomplete')).toBe('off');
      expect(input.getAttribute('spellcheck')).toBe('false');
      expect(input.getAttribute('aria-required')).toBe('true');
      expect(input.type).toBe('text');
    }
    expect(control(TOTAL).getAttribute('inputmode')).toBe('decimal');
    expect(control(NAME).hasAttribute('autocapitalize')).toBe(false);
    expect(control(TOTAL).hasAttribute('autocapitalize')).toBe(false);
  });

  it('CR-4 (51): All fields are required. stands above the fields, and the currency and total hints are linked by aria-describedby', () => {
    const required = must(
      [...el.querySelectorAll('p')].find((p) => p.textContent === 'All fields are required.'),
      'required text',
    );
    expect(required.compareDocumentPosition(control(NAME)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(must(el.querySelector('#new-currency-hint'), 'currency hint').textContent).toBe('The 3-letter ISO 4217 code, in capital letters.');
    expect(must(el.querySelector('#new-totalAmount-hint'), 'total hint').textContent).toBe(
      'Use a point for decimals, such as 1250.00. No commas or currency sign.',
    );
    expect(control(CURRENCY).getAttribute('aria-describedby')).toBe('new-currency-hint');
    expect(control(TOTAL).getAttribute('aria-describedby')).toBe('new-totalAmount-hint');
    expect(control(NAME).hasAttribute('aria-describedby')).toBe(false);
  });

  // ---- 52: the request ----

  it('CR-5 (52): typing sends nothing, and one submit event sends exactly one POST with name and currency as typed and the total as a number', async () => {
    await fill('  Acme Ltd  ', 'eur', '1250.5');
    http.expectNone(() => true);

    await submit();

    const request = post();
    expect(request.request.method).toBe('POST');
    expect(request.request.urlWithParams).toBe(ORDERS_URL);
    expect(request.request.body).toEqual({ customerName: '  Acme Ltd  ', totalAmount: 1250.5, currency: 'eur' });
    expect(typeof (request.request.body as { totalAmount: unknown }).totalAmount).toBe('number');
    expect(request.request.serializeBody()).toBe('{"customerName":"  Acme Ltd  ","totalAmount":1250.5,"currency":"eur"}');
    http.expectNone(() => true);
    answer(request, 201, order());
  });

  it.each([
    ['1250.5', 1250.5],
    [' 0.01 ', 0.01],
    ['7', 7],
    ['0', 0],
    ['1000000000', 1_000_000_000],
    ['12.50', 12.5],
  ])('CR-6 (52): the total %j is sent as the JSON number %j', async (typed, sent) => {
    await fill('Acme', 'EUR', typed);

    await submit();

    const request = post();
    expect((request.request.body as { totalAmount: number }).totalAmount).toBe(sent);
    answer(request, 201, order());
  });

  // ---- 53: in flight ----

  it('CR-7 (53): in flight the button is aria-disabled and focusable, the fields are readonly, the status says so and a second submit sends nothing', async () => {
    await fill();
    button().focus();

    submitEvent();
    submitEvent(); // a second event with no settle between: the guard is synchronous
    await settle();

    const requests = http.match((r) => r.method === 'POST');
    expect(requests.length).toBe(1);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(button().disabled).toBe(false);
    expect(document.activeElement).toBe(button());
    for (const input of [control(NAME), control(CURRENCY), control(TOTAL)]) {
      expect(input.hasAttribute('readonly')).toBe(true);
      expect(input.disabled).toBe(false);
    }
    expect(statusText()).toBe(SUBMITTING);

    button().click(); // a click on the aria-disabled button is a submit event too
    await settle();
    http.expectNone(() => true);

    answer(requests[0], 201, order());
    await settle();
    expect(button().hasAttribute('aria-disabled')).toBe(false);
    expect(control(NAME).hasAttribute('readonly')).toBe(false);
  });

  it('CR-8 (53): the guard is released after a failure, so a new user submit sends a new POST', async () => {
    await submitAndAnswer((request) => answer(request, 500, 'boom'));
    expect(emitted).toHaveBeenCalledTimes(1);

    await submit();

    answer(post(), 201, order());
    await settle();
  });

  // ---- 54: success ----

  it.each([200, 201, 202])('CR-9 (54): a %i with a valid order body shows the success text from the body, clears the fields and focuses Customer name', async (status) => {
    await fill('  typed name  ', 'eur', '1250');
    button().focus();
    await submit();

    answer(post(), status, order({ customerName: 'Acme Ltd', totalAmount: 1250, currency: 'EUR' }));
    await settle();

    expect(statusText()).toBe(`Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00.`);
    expect(values()).toEqual(['', '', '']);
    expect(document.activeElement).toBe(control(NAME));
    expect(alertParagraphs()).toEqual([]);
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(button().hasAttribute('aria-disabled')).toBe(false);
  });

  it('CR-10 (54): the success text takes the name, currency and total from the response, grouped to two decimals', async () => {
    await submitAndAnswer((request) => answer(request, 201, order({ customerName: 'Trimmed Name', currency: 'JPY', totalAmount: 5.5 })));

    expect(statusText()).toBe(`Order created as a draft: Trimmed Name, JPY${NBSP}5.50.`);
  });

  it('CR-11 (54): when a filter is applied the success text adds the filter sentence', async () => {
    fixture.componentRef.setInput('filtersApplied', true);
    fixture.detectChanges();

    await submitAndAnswer((request) => answer(request, 201, order()));

    expect(statusText()).toBe(`Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00. ${FILTER_SENTENCE}`);
  });

  it('CR-12 (54): the success text stays while the user types and until the next submit starts', async () => {
    await submitAndAnswer((request) => answer(request, 201, order()));
    const success = statusText();

    await fill('Next', 'USD', '5');
    expect(statusText()).toBe(success);

    await submit();
    expect(statusText()).toBe(SUBMITTING);
    answer(post(), 201, order({ customerName: 'Next', currency: 'USD', totalAmount: 5 }));
    await settle();
    expect(statusText()).toBe(`Order created as a draft: Next, USD${NBSP}5.00.`);
  });

  // ---- 55: 400 ----

  it.each([
    ['customerName', NAME, 'new-customerName', null],
    ['currency', CURRENCY, 'new-currency', 'new-currency-hint'],
    ['totalAmount', TOTAL, 'new-totalAmount', 'new-totalAmount-hint'],
  ])('CR-13 (55): a 400 with the key %s shows the server message next to the field, marks it invalid and describes it by the message, and keeps the values', async (key, label, id, hint) => {
    const message = `${key} was rejected by the server.`;

    await submitAndAnswer((request) => answer(request, 400, { title: 'One or more validation errors occurred.', errors: { [key]: [message] } }));

    expect(errorText(`${id}-error`)).toBe(message);
    const field = control(label);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')?.split(' ')).toEqual(hint === null ? [`${id}-error`] : [hint, `${id}-error`]);
    expect(document.activeElement).toBe(field);
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
    expect(statusText()).toBe('');
    expect(emitted).not.toHaveBeenCalled();
  });

  it('CR-14 (55): a 400 with several keys shows each message by its field, the first invalid field in screen order has focus, and other keys go to the alert', async () => {
    await submitAndAnswer((request) =>
      answer(request, 400, {
        errors: {
          totalAmount: ['totalAmount is bad.'],
          page: ['other key message.'],
          currency: ['currency is bad.', 'second.'],
          customerName: ['customerName is bad.'],
        },
      }),
    );

    expect(errorText('new-customerName-error')).toBe('customerName is bad.');
    expect(errorText('new-currency-error')).toBe('currency is bad. second.');
    expect(errorText('new-totalAmount-error')).toBe('totalAmount is bad.');
    expect([...el.querySelectorAll('[aria-invalid="true"]')].length).toBe(3);
    expect(document.activeElement).toBe(control(NAME));
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY, 'other key message.']);
  });

  it.each([
    ['other keys only', { errors: { page: ['page is bad.'], other: ['other is bad.'] } }, [NOT_CREATED, 'page is bad.', 'other is bad.']],
    ['no errors member', { title: 'Bad Request' }, [NOT_CREATED]],
    ['a text body', 'Bad Request', [NOT_CREATED]],
    ['a null body', null, [NOT_CREATED]],
    ['an errors array', { errors: ['x'] }, [NOT_CREATED]],
  ])('CR-15 (55): a 400 with %s shows the alert-level text with the server messages, marks no field and keeps the values and focus', async (_name, body, paragraphs) => {
    await fill();
    button().focus();
    await submit();

    answer(post(), 400, body);
    await settle();

    expect(alertParagraphs()).toEqual(paragraphs);
    expect(el.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(el.querySelector('.field-error')).toBeNull();
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(document.activeElement).toBe(button());
    expect(emitted).not.toHaveBeenCalled();
  });

  it('CR-16 (55): server messages are shown as text, never as markup', async () => {
    const hostile = '<img src=x onerror=alert(1)>';

    await submitAndAnswer((request) => answer(request, 400, { errors: { customerName: [hostile], page: [hostile] } }));

    expect(el.querySelector('img')).toBeNull();
    expect(errorText('new-customerName-error')).toBe(hostile);
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY, hostile]);
  });

  // ---- 56 to 59: refused ----

  /** Answers the POST, advances timers far past any retry delay, and asserts that nothing else was sent. */
  async function expectNothingRetried(respond: (request: TestRequest) => void): Promise<void> {
    await fill();
    vi.useFakeTimers();
    submitEvent();
    respond(post());
    await vi.advanceTimersByTimeAsync(600_000);
    fixture.detectChanges();
    http.expectNone(() => true);
    vi.useRealTimers();
    await settle();
  }

  it('CR-17 (56): a 401 says the user is not signed in, keeps the values and retries nothing', async () => {
    await expectNothingRetried((request) => answer(request, 401, '<html>login</html>'));

    expect(alertParagraphs()).toEqual([UNAUTHENTICATED]);
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(statusText()).toBe('');
    expect(emitted).not.toHaveBeenCalled();
  });

  it('CR-18 (57): a 403 says the user may not create orders, keeps the values and retries nothing', async () => {
    await expectNothingRetried((request) => answer(request, 403, null));

    expect(alertParagraphs()).toEqual([FORBIDDEN]);
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(emitted).not.toHaveBeenCalled();
  });

  it.each([
    ['7', 'Wait 7 seconds'],
    ['1', 'Wait 1 second'],
    [undefined, 'Wait a moment'],
    ['soon', 'Wait a moment'],
    ['0', 'Wait a moment'],
  ])('CR-19 (58): a 429 with Retry-After %j says "%s", keeps the values and retries nothing', async (header, wait) => {
    const headers: Record<string, string> = header === undefined ? {} : { 'Retry-After': header };

    await expectNothingRetried((request) => answer(request, 429, { title: 'Too many requests.' }, headers));

    expect(alertParagraphs()).toEqual([`The order was not created. Too many requests were made. ${wait}, then try again.`]);
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(emitted).not.toHaveBeenCalled();
    expect(el.querySelectorAll('button').length).toBe(1);
  });

  it('CR-20 (59): a 413 says the order was not created because the entries are too long, and keeps the values', async () => {
    await expectNothingRetried((request) => answer(request, 413, { detail: 'internal text' }));

    expect(alertParagraphs()).toEqual([TOO_LARGE]);
    expect(el.textContent).not.toContain('internal text');
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(emitted).not.toHaveBeenCalled();
  });

  it.each([404, 405, 409, 415, 422])('CR-21 (59): the other 4xx status %i says only that the order was not created, differently from a 413', async (status) => {
    await expectNothingRetried((request) => answer(request, status, { detail: 'internal text' }));

    expect(alertParagraphs()).toEqual([NOT_CREATED]);
    expect(alertParagraphs()).not.toEqual([TOO_LARGE]);
    expect(el.textContent).not.toContain('internal text');
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(emitted).not.toHaveBeenCalled();
  });

  // ---- 60: unknown outcome ----

  const unknownOutcomes: [string, (request: TestRequest) => void][] = [
    ['status 0 (network error)', (r) => r.error(new ProgressEvent('error'))],
    ['a 500 with a text body', (r) => answer(r, 500, 'server secret text')],
    ['a 502', (r) => answer(r, 502, null)],
    ['a 503 with Retry-After', (r) => answer(r, 503, { detail: 'server secret text' }, { 'Retry-After': '5' })],
    ['a 200 with an empty object', (r) => answer(r, 200, {})],
    ['a 201 with an HTML string', (r) => answer(r, 201, '<html>not an order</html>')],
    ['a 201 with an order that has no currency', (r) => answer(r, 201, { ...order(), currency: undefined })],
    ['a 204 with no body', (r) => answer(r, 204, null)],
  ];

  it.each(unknownOutcomes)('CR-22 (60): %s says to check the list, keeps the values, emits created, and never sends the POST again, also after timers advance', async (_name, respond) => {
    await expectNothingRetried(respond);

    expect(alertParagraphs()).toEqual([UNKNOWN]);
    expect(el.textContent).not.toContain('server secret text');
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(statusText()).toBe('');
    expect(emitted).toHaveBeenCalledTimes(1);
    // No Try again or retry control: the one button is Create order, and no other control is in the form or the alert (TQ-030).
    expect(el.querySelectorAll('button').length).toBe(1);
    expect(button().type).toBe('submit');
    expect(el.querySelectorAll('a, [role="button"], input[type="button"], input[type="submit"]').length).toBe(0);
  });

  it('CR-23 (60): a failure that is not an HTTP error is an unknown outcome too', async () => {
    vi.spyOn(OrdersApiService.prototype, 'create').mockReturnValue(throwError(() => new URIError('URI malformed')));

    await fill();
    await submit();

    expect(alertParagraphs()).toEqual([UNKNOWN]);
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    http.expectNone(() => true);
  });

  it('CR-24 (60): an unknown outcome adds the filter sentence when a filter is applied, and only a new user submit sends another POST', async () => {
    fixture.componentRef.setInput('filtersApplied', true);
    fixture.detectChanges();

    await submitAndAnswer((request) => answer(request, 503, null));

    expect(alertParagraphs()).toEqual([`${UNKNOWN} ${FILTER_SENTENCE}`]);

    await submit();
    answer(post(), 201, order());
    await settle();
    expect(statusText()).toBe(`Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00. ${FILTER_SENTENCE}`);
    expect(alertParagraphs()).toEqual([]);
  });

  // ---- 61: privacy ----

  /**
   * Watches the places a typed name could reach besides the one POST body: the page URL, history, web storage, cookies,
   * every console method, the document title, `fetch` and `navigator.sendBeacon` (SEC-001). The returned function asserts
   * that none of them was written or called. It cannot see a third-party telemetry SDK: there is none in this app, and
   * the same rule applies if one is added (`frontend/CLAUDE.md`, "Errors and telemetry").
   */
  function watchPrivacySinks(): () => void {
    const href = location.href;
    const cookie = document.cookie;
    const title = document.title;
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const pushState = vi.spyOn(history, 'pushState');
    const replaceState = vi.spyOn(history, 'replaceState');
    const consoles = (Object.keys(console) as (keyof Console)[])
      .filter((method) => typeof console[method] === 'function')
      .map((method) => vi.spyOn(console, method as 'log'));
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const beaconSpy = vi.fn();
    Object.defineProperty(navigator, 'sendBeacon', { value: beaconSpy, configurable: true, writable: true }); // jsdom has none
    return () => {
      expect(location.href).toBe(href);
      expect(document.cookie).toBe(cookie);
      expect(document.title).toBe(title);
      expect(setItem).not.toHaveBeenCalled();
      expect(pushState).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
      expect(consoles.length).toBeGreaterThan(0);
      consoles.forEach((spy) => expect(spy).not.toHaveBeenCalled());
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(beaconSpy).not.toHaveBeenCalled();
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    };
  }

  const privacyCases: [string, (request: TestRequest) => void][] = [
    ['a 201', (r) => answer(r, 201, order({ customerName: 'Secret Person' }))],
    ['a field-level 400', (r) => answer(r, 400, { errors: { customerName: ['customerName is bad.'] } })],
    ['an alert-level 400', (r) => answer(r, 400, { errors: { page: ['page is bad.'] } })],
    ['a 401', (r) => answer(r, 401, null)],
    ['a 403', (r) => answer(r, 403, null)],
    ['a 413', (r) => answer(r, 413, null)],
    ['a 429', (r) => answer(r, 429, null, { 'Retry-After': '7' })],
    ['a 404', (r) => answer(r, 404, null)],
    ['a 500', (r) => answer(r, 500, 'server secret text')],
    ['a 503', (r) => answer(r, 503, null)],
    ['status 0', (r) => r.error(new ProgressEvent('error'))],
    ['a 200 with an invalid body', (r) => answer(r, 200, '<html></html>')],
  ];

  it.each(privacyCases)('CR-25 (61): a name submitted and answered with %s is written to no URL, history, storage, cookie or console, and no error text is rendered', async (_name, respond) => {
    const expectNothingWritten = watchPrivacySinks();
    await fill('Secret Person', 'EUR', '10');
    await submit();
    const request = post();
    expect(request.request.urlWithParams).not.toContain('Secret');
    expect(request.request.headers.keys().some((key) => request.request.headers.get(key)?.includes('Secret'))).toBe(false);

    respond(request);
    await settle();

    expectNothingWritten();
    const text = el.textContent ?? '';
    for (const fragment of ['Http failure', 'HttpErrorResponse', ORDERS_URL, 'api.example.com', 'server secret text']) {
      expect(text).not.toContain(fragment);
    }
  });

  it('CR-26 (61): a name that the typed value shares with a rendered message is only text; the form has no link, router or storage attribute', async () => {
    await submitAndAnswer((request) => answer(request, 400, { errors: { customerName: ['customerName is bad.'] } }));

    expect(el.querySelectorAll('a').length).toBe(0);
    expect(el.querySelector('[routerLink], [href], [formaction]')).toBeNull();
    expect(el.innerHTML).not.toContain('Acme Ltd');
  });

  it('CR-39 (61, SEC-001): a client-invalid submit with a typed name writes it nowhere and sends nothing', async () => {
    const expectNothingWritten = watchPrivacySinks();
    await fill('Secret Person', 'EUR', '1,5');

    await submit();

    http.expectNone(() => true);
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
    expectNothingWritten();
  });

  it.each([
    ['a failure that is not an HTTP error', () => throwError(() => new URIError('URI malformed Secret Person'))],
    ['a synchronous throw of the API client', () => { throw new URIError('URI malformed Secret Person'); }],
  ])('CR-40 (61, SEC-001): %s writes the name nowhere and renders no error text', async (_name, create) => {
    vi.spyOn(OrdersApiService.prototype, 'create').mockImplementation(create);
    const expectNothingWritten = watchPrivacySinks();
    await fill('Secret Person', 'EUR', '10');

    await submit();

    expect(alertParagraphs()).toEqual([UNKNOWN]);
    expect(el.textContent).not.toContain('URI malformed');
    expectNothingWritten();
  });

  // ---- UX-1, QG-3, SEC-002, SEC-003 ----

  it('CR-41 (64, UX-1): a second identical client failure re-creates the alert paragraph with the same text, and the alert element stays', async () => {
    const alert = alertEl();
    await submit();
    const first = must(alert.querySelector('p'), 'first paragraph');
    expect(first.textContent).toBe(FIELDS_SUMMARY);

    await submit();

    const second = must(alert.querySelector('p'), 'second paragraph');
    expect(second.textContent).toBe(FIELDS_SUMMARY);
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(alertEl()).toBe(alert);
    expect(alert.querySelectorAll('p').length).toBe(1);
  });

  it('CR-42 (64, QG-3a): a client-invalid submit after a success clears the old success text', async () => {
    await submitAndAnswer((request) => answer(request, 201, order()));
    expect(statusText()).toContain('Order created as a draft');

    await submit(); // the fields are empty after a success: the client checks fail

    http.expectNone(() => true);
    expect(statusText()).toBe('');
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
  });

  it('CR-43 (54, 60, QG-3b): the filter sentence is fixed when the answer arrives and does not follow later changes of filtersApplied', async () => {
    await submitAndAnswer((request) => answer(request, 201, order()));
    const withoutSentence = `Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00.`;
    expect(statusText()).toBe(withoutSentence);

    fixture.componentRef.setInput('filtersApplied', true);
    fixture.detectChanges();
    await settle();
    expect(statusText()).toBe(withoutSentence);

    await submit(); // invalid: clears the status
    await fill();
    await submit();
    answer(post(), 503, null);
    await settle();
    expect(alertParagraphs()).toEqual([`${UNKNOWN} ${FILTER_SENTENCE}`]);

    fixture.componentRef.setInput('filtersApplied', false);
    fixture.detectChanges();
    await settle();
    expect(alertParagraphs()).toEqual([`${UNKNOWN} ${FILTER_SENTENCE}`]);
  });

  it('CR-44 (60, QG-3d): a synchronous throw from the API client is an unknown outcome and the form stays usable', async () => {
    const create = vi.spyOn(OrdersApiService.prototype, 'create').mockImplementation(() => {
      throw new URIError('URI malformed');
    });
    await fill();

    await submit();

    expect(alertParagraphs()).toEqual([UNKNOWN]);
    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(button().hasAttribute('aria-disabled')).toBe(false);
    expect(control(NAME).hasAttribute('readonly')).toBe(false);
    http.expectNone(() => true);

    create.mockRestore();
    await submit();

    expect(alertParagraphs()).toEqual([]);
    answer(post(), 201, order());
    await settle();
    expect(statusText()).toContain('Order created as a draft');
  });

  it('CR-45 (SEC-002): the submit event is default-prevented, so the browser never navigates with the name in a URL, and no input has a name attribute', async () => {
    const invalid = new Event('submit', { cancelable: true, bubbles: true });
    form().dispatchEvent(invalid);
    await settle();
    expect(invalid.defaultPrevented).toBe(true);

    await fill('Secret Person', 'EUR', '10');
    const valid = new Event('submit', { cancelable: true, bubbles: true });
    form().dispatchEvent(valid);
    await settle();

    expect(valid.defaultPrevented).toBe(true);
    expect(post().request.urlWithParams).not.toContain('Secret');
    expect(el.querySelectorAll('input').length).toBe(3);
    expect(el.querySelectorAll('[name]').length).toBe(0);
    expect(form().hasAttribute('action')).toBe(false);
    expect(form().hasAttribute('method')).toBe(false);
  });

  it('CR-46 (SEC-003): a success body whose customerName holds markup is shown as literal text, with no child element in the status', async () => {
    const hostile = '<img src=x onerror=alert(1)><b>bold</b>';

    await submitAndAnswer((request) => answer(request, 201, order({ customerName: hostile })));

    expect(statusText()).toBe(`Order created as a draft: ${hostile}, EUR${NBSP}1,250.00.`);
    expect(statusEl().children.length).toBe(0);
    expect(el.querySelector('img, b')).toBeNull();
  });

  // ---- 63: roles and labels ----

  it('CR-27 (63): every control has a label, and the form owns one status and one alert from first render that are never removed', async () => {
    const status = statusEl();
    const alert = alertEl();
    expect(el.querySelectorAll('[role="status"]').length).toBe(1);
    expect(el.querySelectorAll('[role="alert"]').length).toBe(1);
    for (const input of el.querySelectorAll('input')) {
      expect(el.querySelectorAll(`label[for="${input.id}"]`).length).toBe(1);
    }
    expect(el.querySelectorAll('button').length).toBe(1);
    expect(button().textContent?.trim()).toBe(CREATE);

    await fill();
    await submit();
    expect(statusEl()).toBe(status);
    expect(alertEl()).toBe(alert);
    answer(post(), 500, null);
    await settle();
    expect(statusEl()).toBe(status);
    expect(alertEl()).toBe(alert);
    expect(alertParagraphs()).toEqual([UNKNOWN]);

    await submit();
    answer(post(), 201, order());
    await settle();
    expect(statusEl()).toBe(status);
    expect(alertEl()).toBe(alert);
    expect(el.querySelectorAll('[role="status"]').length).toBe(1);
    expect(el.querySelectorAll('[role="alert"]').length).toBe(1);
  });

  it('CR-28 (63): it submits through its submit event: one form holds the inputs and a submit button, with no click-only control', async () => {
    // jsdom has no implicit submission on Enter: assert its precondition, a submit button and the inputs in one form (OD-036).
    for (const input of el.querySelectorAll('input')) {
      expect(input.form).toBe(form());
    }
    expect(button().type).toBe('submit');
    expect(button().form).toBe(form());
    expect(el.querySelectorAll('a, [role="button"]').length).toBe(0);

    await fill();
    await submit();
    answer(post(), 201, order());
    await settle();
  });

  // ---- 64: client checks ----

  it('CR-29 (64): blank name, currency and total send nothing, show their three messages linked by aria-describedby, show the summary and focus the name', async () => {
    await type(NAME, '   ');
    await type(CURRENCY, ' ');

    await submit();

    http.expectNone(() => true);
    expect(errorText('new-customerName-error')).toBe(NAME_BLANK);
    expect(errorText('new-currency-error')).toBe(CURRENCY_BLANK);
    expect(errorText('new-totalAmount-error')).toBe(TOTAL_BLANK);
    expect(control(NAME).getAttribute('aria-describedby')).toBe('new-customerName-error');
    expect(control(CURRENCY).getAttribute('aria-describedby')).toBe('new-currency-hint new-currency-error');
    expect(control(TOTAL).getAttribute('aria-describedby')).toBe('new-totalAmount-hint new-totalAmount-error');
    for (const input of el.querySelectorAll('input')) {
      expect(input.getAttribute('aria-invalid')).toBe('true');
    }
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
    expect(document.activeElement).toBe(control(NAME));
    expect(emitted).not.toHaveBeenCalled();
    expect(button().hasAttribute('aria-disabled')).toBe(false);
  });

  it.each([
    ['the name', ['', 'EUR', '10'], 'new-customerName', NAME_BLANK, NAME],
    ['the currency', ['Acme', '  ', '10'], 'new-currency', CURRENCY_BLANK, CURRENCY],
    ['the total', ['Acme', 'EUR', ''], 'new-totalAmount', TOTAL_BLANK, TOTAL],
    ['the total (spaces only)', ['Acme', 'EUR', '   '], 'new-totalAmount', TOTAL_BLANK, TOTAL],
  ])('CR-30 (64): a blank %s alone sends nothing and puts its message and focus on that field only', async (_name, [name, currency, total], id, message, label) => {
    await fill(name, currency, total);

    await submit();

    http.expectNone(() => true);
    expect(errorText(`${id}-error`)).toBe(message);
    expect(el.querySelectorAll('[aria-invalid="true"]').length).toBe(1);
    expect(document.activeElement).toBe(control(label));
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
  });

  it.each(['1,250', '1.005', '12e3', '-1', '+1', '.5', '5.', '1 000', 'abc', '0x10', '1250.000', '€5', 'Infinity'])(
    'CR-31 (64): the total %j fails the shape check, sends nothing and shows its message with focus',
    async (total) => {
      await fill('Acme', 'EUR', total);

      await submit();

      http.expectNone(() => true);
      expect(errorText('new-totalAmount-error')).toBe(TOTAL_SHAPE);
      expect(control(TOTAL).getAttribute('aria-invalid')).toBe('true');
      expect(control(TOTAL).getAttribute('aria-describedby')).toBe('new-totalAmount-hint new-totalAmount-error');
      expect(document.activeElement).toBe(control(TOTAL));
      expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
    },
  );

  it.each(['0', '0.5', '10', '10.5', '10.55', '007', ' 12.30 ', '99999999999'])('CR-32 (64): the total %j passes the client check and is sent', async (total) => {
    await fill('Acme', 'EUR', total);

    await submit();

    expect(errorText('new-totalAmount-error')).toBeNull();
    answer(post(), 201, order());
    await settle();
  });

  it('CR-33 (64): the client does not check the name length, the currency shape or the total range: those go to the server', async () => {
    await fill('x'.repeat(300), 'eur', '0');

    await submit();

    const request = post();
    expect((request.request.body as { customerName: string }).customerName.length).toBe(300);
    expect((request.request.body as { currency: string }).currency).toBe('eur');
    answer(request, 400, { errors: { currency: ['currency is bad.'] } });
    await settle();
  });

  it('CR-34 (64): messages and invalid marks clear when the next submit starts', async () => {
    await submit();
    expect(el.querySelectorAll('[aria-invalid="true"]').length).toBe(3);
    await fill();

    await submit();

    expect(el.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(el.querySelector('.field-error')).toBeNull();
    expect(alertParagraphs()).toEqual([]);
    expect(statusText()).toBe(SUBMITTING);
    answer(post(), 201, order());
    await settle();
  });

  // ---- 65: state matrix ----

  /** [state, answer to the POST, alert paragraphs, status text, where focus is afterwards, values kept, list asked again] */
  const matrix: [string, (request: TestRequest) => void, string[], string, 'name' | 'first-invalid' | 'unmoved', boolean, boolean][] = [
    ['Success', (r) => answer(r, 201, order()), [], `Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00.`, 'name', false, true],
    ['400 field', (r) => answer(r, 400, { errors: { currency: ['currency is bad.'] } }), [FIELDS_SUMMARY], '', 'first-invalid', true, false],
    ['400 other', (r) => answer(r, 400, { errors: { page: ['page is bad.'] } }), [NOT_CREATED, 'page is bad.'], '', 'unmoved', true, false],
    ['401', (r) => answer(r, 401, null), [UNAUTHENTICATED], '', 'unmoved', true, false],
    ['403', (r) => answer(r, 403, null), [FORBIDDEN], '', 'unmoved', true, false],
    ['413', (r) => answer(r, 413, null), [TOO_LARGE], '', 'unmoved', true, false],
    ['429', (r) => answer(r, 429, null, { 'Retry-After': '3' }), ['The order was not created. Too many requests were made. Wait 3 seconds, then try again.'], '', 'unmoved', true, false],
    ['Other 4xx', (r) => answer(r, 404, null), [NOT_CREATED], '', 'unmoved', true, false],
    ['Unknown outcome', (r) => answer(r, 500, null), [UNKNOWN], '', 'unmoved', true, true],
  ];

  it('CR-35 (65): idle on first render has empty fields, empty status and alert, and focus is not moved', () => {
    expect(values()).toEqual(['', '', '']);
    expect(statusText()).toBe('');
    expect(alertParagraphs()).toEqual([]);
    expect(el.contains(document.activeElement)).toBe(false);
    expect(el.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(button().hasAttribute('aria-disabled')).toBe(false);
  });

  it('CR-36 (65): client invalid keeps the typed values, marks the invalid ones, focuses the first and shows the alert and the field message', async () => {
    await fill('Acme', 'EUR', '1,5');

    await submit();

    expect(values()).toEqual(['Acme', 'EUR', '1,5']);
    expect(control(TOTAL).getAttribute('aria-invalid')).toBe('true');
    expect(control(NAME).hasAttribute('aria-invalid')).toBe(false);
    expect(document.activeElement).toBe(control(TOTAL));
    expect(alertParagraphs()).toEqual([FIELDS_SUMMARY]);
    expect(errorText('new-totalAmount-error')).toBe(TOTAL_SHAPE);
    expect(statusText()).toBe('');
  });

  it('CR-37 (65): submitting keeps the values, makes the fields readonly, does not move focus and announces the status', async () => {
    await fill();
    button().focus();

    await submit();

    expect(values()).toEqual(['Acme Ltd', 'EUR', '1250.00']);
    expect(control(NAME).readOnly).toBe(true);
    expect(statusText()).toBe(SUBMITTING);
    expect(alertParagraphs()).toEqual([]);
    expect(document.activeElement).toBe(button());
    answer(post(), 201, order());
    await settle();
  });

  it.each(matrix)('CR-38 (65): %s shows its exact texts, the right focus and the right values', async (_state, respond, alert, status, focus, kept, listAsked) => {
    await fill();
    button().focus();
    await submit();

    respond(post());
    await settle();

    expect(alertParagraphs()).toEqual(alert);
    expect(statusText()).toBe(status);
    expect(values()).toEqual(kept ? ['Acme Ltd', 'EUR', '1250.00'] : ['', '', '']);
    expect(emitted).toHaveBeenCalledTimes(listAsked ? 1 : 0);
    if (focus === 'name') {
      expect(document.activeElement).toBe(control(NAME));
    } else if (focus === 'first-invalid') {
      expect(document.activeElement).toBe(control(CURRENCY));
    } else {
      expect(document.activeElement).toBe(button());
    }
    expect(el.querySelectorAll('button').length).toBe(1);
  });
});
