import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { App } from './app';
import { OrderResponse } from './features/orders/models';

const NBSP = ' ';
const FILTER_SENTENCE = 'Filters are applied, so the list may not show it. Clear filters to see all orders.';
const UNKNOWN = 'It is not known whether the order was created. Check the list before you try again, so it is not created twice.';
const PAGE_SIZE = 20;

function order(id: string, customerName = `Customer ${id}`, overrides: Partial<OrderResponse> = {}): OrderResponse {
  return { id, customerName, totalAmount: 1250, currency: 'EUR', status: 'draft', createdAt: '2026-11-28T23:30:00Z', ...overrides };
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

describe('App (the create form above the list)', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(App);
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

  /** A list request: a GET of the orders URL. The create POST has the same URL, so the method decides. */
  function listRequest(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/orders');
  }

  function createRequest(): TestRequest {
    return http.expectOne((r) => r.method === 'POST' && r.url === '/api/orders');
  }

  function expectNoRequest(): void {
    http.expectNone(() => true);
  }

  /** Renders and answers the first list load. */
  async function loaded(items: OrderResponse[] = [order('1')], totalCount = items.length): Promise<void> {
    fixture.detectChanges();
    const first = listRequest();
    await settle();
    first.flush(pageOf(items, totalCount));
    await settle();
  }

  function listForm(): HTMLFormElement {
    return must(el.querySelector<HTMLFormElement>('form[role="search"]'), 'list form');
  }

  function createForm(): HTMLFormElement {
    return must(el.querySelector<HTMLFormElement>('section form'), 'create form');
  }

  function control(form: HTMLFormElement, label: string): HTMLInputElement {
    const labelEl = must(
      [...form.querySelectorAll('label')].find((l) => l.textContent?.trim() === label),
      `label ${label}`,
    );
    return must(form.querySelector<HTMLInputElement>(`#${labelEl.htmlFor}`), `control ${label}`);
  }

  async function type(form: HTMLFormElement, label: string, value: string): Promise<void> {
    const input = control(form, label);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  async function applyNameFilter(name: string): Promise<void> {
    await type(listForm(), 'Customer name', name);
    must(listForm().querySelector<HTMLButtonElement>('button[type="submit"]'), 'search button').click();
    await settle();
    listRequest().flush(pageOf([order('1', `${name} one`)], 1));
    await settle();
  }

  async function fillAndSubmitCreate(): Promise<void> {
    await type(createForm(), 'Customer name', 'Acme Ltd');
    await type(createForm(), 'Currency', 'EUR');
    await type(createForm(), 'Total', '1250');
    createForm().requestSubmit();
    await settle();
  }

  function createStatus(): string {
    return must(createForm().querySelector('[role="status"]'), 'create status').textContent?.trim() ?? '';
  }

  function createAlert(): string {
    return must(createForm().querySelector('[role="alert"]'), 'create alert').textContent?.trim() ?? '';
  }

  function listStatus(): string {
    return must(
      [...el.querySelectorAll('[role="status"]')].find((s) => !createForm().contains(s)),
      'list status',
    ).textContent?.trim() ?? '';
  }

  function listAlert(): string {
    return must(
      [...el.querySelectorAll('[role="alert"]')].find((a) => !createForm().contains(a)),
      'list alert',
    ).textContent ?? '';
  }

  // ---- structure ----

  it('AP-1: the create form sits above the list, both are on one page, and no id is used twice', async () => {
    await loaded();

    const section = must(el.querySelector('section'), 'create section');
    const search = listForm();
    expect(section.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(must(el.querySelector('h2'), 'first h2').textContent).toBe('New order');

    const ids = [...el.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith('new-')).length).toBeGreaterThan(0);
    expect([...createForm().querySelectorAll('[id]')].every((e) => e.id.startsWith('new-'))).toBe(true);
    expect([...search.querySelectorAll('[id]')].some((e) => e.id.startsWith('new-'))).toBe(false);
    expect(el.querySelectorAll('[role="status"]').length).toBe(2);
    expect(el.querySelectorAll('[role="alert"]').length).toBe(2);
  });

  it('AP-2: rendering sends one list GET and no POST, and typing in the create form sends nothing', async () => {
    await loaded();

    await type(createForm(), 'Customer name', 'Acme');
    await type(createForm(), 'Currency', 'EUR');

    expectNoRequest();
  });

  // ---- 54: success ----

  it('AP-3 (54): after a success one list GET for page 1 is sent with the applied filters, never the typed ones, and the form reports the filter', async () => {
    await loaded();
    await applyNameFilter('acme');
    await type(listForm(), 'Customer name', 'typed but not applied');

    await fillAndSubmitCreate();
    createRequest().flush(order('9', 'Acme Ltd'), { status: 201, statusText: 'Created' });
    await settle();

    const reload = listRequest();
    expect(reload.request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
    expect(createStatus()).toBe(`Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00. ${FILTER_SENTENCE}`);
    expect(control(createForm(), 'Customer name').value).toBe('');
    expect(document.activeElement).toBe(control(createForm(), 'Customer name'));
    expect(control(listForm(), 'Customer name').value).toBe('typed but not applied');
    reload.flush(pageOf([order('9', 'acme Ltd')], 1));
    await settle();
    expect(createStatus()).toContain('Order created as a draft');
    expectNoRequest();
  });

  it('AP-4 (54): with no filter applied the success text has no filter sentence, and the reload asks for page 1 only', async () => {
    await loaded();

    await fillAndSubmitCreate();
    createRequest().flush(order('9', 'Acme Ltd'), { status: 201, statusText: 'Created' });
    await settle();

    const reload = listRequest();
    expect(reload.request.urlWithParams).toBe('/api/orders?page=1');
    expect(createStatus()).toBe(`Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00.`);
    reload.flush(pageOf([order('9', 'Acme Ltd'), order('1')], 2));
    await settle();
    expect(listStatus()).toBe('2 orders. Page 1 of 1.');
    expect(el.textContent).toContain('Acme Ltd');
  });

  it('AP-5 (54): the reload supersedes a list request in flight, and the older answer is never shown', async () => {
    fixture.detectChanges();
    const inFlight = listRequest();
    await settle();

    await fillAndSubmitCreate();
    createRequest().flush(order('9', 'Acme Ltd'), { status: 201, statusText: 'Created' });
    await settle();

    expect(inFlight.cancelled).toBe(true);
    const reload = listRequest();
    reload.flush(pageOf([order('9', 'Fresh row')], 1));
    await settle();
    expect(el.textContent).toContain('Fresh row');
  });

  it('AP-6 (54): when the reload fails the list shows its own error with Try again and the success text stays', async () => {
    await loaded();

    await fillAndSubmitCreate();
    createRequest().flush(order('9', 'Acme Ltd'), { status: 201, statusText: 'Created' });
    await settle();
    listRequest().flush('server secret text', { status: 500, statusText: 'Server Error' });
    await settle();

    expect(listAlert()).toContain('Orders could not be loaded.');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Try again')).toBe(true);
    expect(createStatus()).toBe(`Order created as a draft: Acme Ltd, EUR${NBSP}1,250.00.`);
    expect(createAlert()).toBe('');
    expect(el.textContent).not.toContain('server secret text');
  });

  // ---- 60: unknown outcome ----

  it('AP-7 (60): after an unknown outcome one list GET is sent with the applied filters, the POST is not sent again and the filter sentence shows', async () => {
    await loaded();
    await applyNameFilter('acme');
    await fillAndSubmitCreate();
    const request = createRequest();

    // Timers are faked before the failure arrives, so a retry timer started by the code could not escape the test.
    vi.useFakeTimers();
    try {
      request.flush('busy', { status: 503, statusText: 'Service Unavailable', headers: { 'Retry-After': '5' } });
      await vi.advanceTimersByTimeAsync(600_000);
      fixture.detectChanges();

      const reload = listRequest();
      expect(reload.request.urlWithParams).toBe('/api/orders?page=1&customerName=acme');
      expect(createAlert()).toBe(`${UNKNOWN} ${FILTER_SENTENCE}`);
      expect(control(createForm(), 'Customer name').value).toBe('Acme Ltd');
      reload.flush(pageOf([order('1')], 1));
      await vi.advanceTimersByTimeAsync(600_000);
      expectNoRequest();
    } finally {
      vi.useRealTimers();
    }
  });

  it('AP-8 (60): an unknown outcome with no filter applied has no filter sentence', async () => {
    await loaded();

    await fillAndSubmitCreate();
    createRequest().error(new ProgressEvent('error'));
    await settle();

    expect(listRequest().request.urlWithParams).toBe('/api/orders?page=1');
    expect(createAlert()).toBe(UNKNOWN);
  });

  it('AP-9 (60): a 2xx with an invalid body is an unknown outcome and reloads the list', async () => {
    await loaded();

    await fillAndSubmitCreate();
    createRequest().flush({ unexpected: true }, { status: 200, statusText: 'OK' });
    await settle();

    expect(createAlert()).toBe(UNKNOWN);
    listRequest().flush(pageOf([order('1')], 1));
  });

  // ---- failures that do not reload ----

  it.each([
    ['a field-level 400', 400, { errors: { currency: ['currency is bad.'] } }],
    ['an alert-level 400', 400, { errors: { page: ['page is bad.'] } }],
    ['a 401', 401, null],
    ['a 403', 403, null],
    ['a 413', 413, null],
    ['a 429', 429, null],
    ['a 404', 404, null],
  ])('AP-10: %s asks for no list reload and leaves the list as it was', async (_name, status, body) => {
    await loaded([order('1', 'Shown row')]);

    await fillAndSubmitCreate();
    createRequest().flush(body, { status, statusText: 'Refused' });
    await settle();

    expectNoRequest();
    expect(el.textContent).toContain('Shown row');
    expect(createStatus()).toBe('');
    expect(createAlert()).not.toBe('');
  });

  // ---- focus after the reload (RD-2, QG-1) ----

  async function loadFailed(): Promise<void> {
    fixture.detectChanges();
    const first = listRequest();
    await settle();
    first.flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();
  }

  it('AP-12 (54, RD-2): after a success the reload removes the list\'s Try again, and focus stays on the form\'s Customer name, not the Results heading', async () => {
    await loadFailed();
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Try again')).toBe(true);

    await fillAndSubmitCreate();
    const request = createRequest();
    // While the create is in flight the user moves focus to the list's Try again, which the reload will remove. The form's
    // success focus on Customer name must win: the list moves focus to Results only when the body would hold it.
    const tryAgain = must(
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Try again'),
      'Try again',
    );
    tryAgain.focus();
    expect(document.activeElement).toBe(tryAgain);

    request.flush(order('9', 'Acme Ltd'), { status: 201, statusText: 'Created' });
    await settle();
    listRequest().flush(pageOf([order('9', 'Acme Ltd')], 1));
    await settle();

    expect(tryAgain.isConnected).toBe(false);
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Try again')).toBe(false);
    expect(document.activeElement).toBe(control(createForm(), 'Customer name'));
    expect(document.activeElement).not.toBe(must(el.querySelector('app-orders h2'), 'results heading'));
  });

  it('AP-13 (60, RD-2): after an unknown outcome with focus on Create order, the reload moves focus nowhere', async () => {
    await loadFailed();
    await type(createForm(), 'Customer name', 'Acme Ltd');
    await type(createForm(), 'Currency', 'EUR');
    await type(createForm(), 'Total', '1250');
    const submitButton = must(createForm().querySelector<HTMLButtonElement>('button[type="submit"]'), 'create button');
    submitButton.focus();
    createForm().requestSubmit();
    await settle();

    createRequest().flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    listRequest().flush(pageOf([order('1')], 1));
    await settle();

    expect(createAlert()).toBe(UNKNOWN);
    expect(document.activeElement).toBe(submitButton);
  });

  it('AP-14 (RD-2): when the user moved focus to the list\'s Try again while the create was in flight, the reload moves focus to Results, not the body', async () => {
    await loadFailed();
    await fillAndSubmitCreate();
    const request = createRequest();
    const tryAgain = must(
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Try again'),
      'Try again',
    );
    tryAgain.focus();

    request.flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    listRequest().flush(pageOf([order('1')], 1));
    await settle();

    expect(tryAgain.isConnected).toBe(false);
    expect(document.activeElement).toBe(must(el.querySelector('app-orders h2'), 'results heading'));
    expect(document.activeElement).not.toBe(document.body);
  });

  it('AP-11: a create that is refused leaves the list untouched, then a corrected submit reloads it once', async () => {
    await loaded();
    await fillAndSubmitCreate();
    createRequest().flush({ errors: { totalAmount: ['totalAmount is bad.'] } }, { status: 400, statusText: 'Bad Request' });
    await settle();
    expectNoRequest();

    createForm().requestSubmit();
    await settle();
    createRequest().flush(order('9', 'Acme Ltd'), { status: 201, statusText: 'Created' });
    await settle();

    listRequest().flush(pageOf([order('9', 'Acme Ltd')], 1));
    await settle();
    expectNoRequest();
  });
});
