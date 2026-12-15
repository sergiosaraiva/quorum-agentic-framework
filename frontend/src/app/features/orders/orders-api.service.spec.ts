import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_BASE_URL } from '../../core/api-config';
import { CREATE_ORDER_FIELDS, CreateOrderRequest, NO_FILTERS, OrderListQuery } from './models';
import { OrdersApiService } from './orders-api.service';

describe('OrdersApiService.list', () => {
  function setup(apiBase?: string) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...(apiBase === undefined ? [] : [{ provide: API_BASE_URL, useValue: apiBase }]),
      ],
    });
    return { api: TestBed.inject(OrdersApiService), http: TestBed.inject(HttpTestingController) };
  }

  function send(api: OrdersApiService, http: HttpTestingController, query: OrderListQuery) {
    api.list(query).subscribe();
    const requests = http.match(() => true);
    expect(requests.length).toBe(1);
    return requests[0].request;
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('SV-1: sends only page for an unfiltered query', () => {
    const { api, http } = setup();

    const request = send(api, http, { page: 1, ...NO_FILTERS });

    expect(request.urlWithParams).toBe('/api/orders?page=1');
    expect(request.params.has('pageSize')).toBe(false);
  });

  it('SV-2: sends customerName, status, createdFrom and createdTo with exactly these names', () => {
    const { api, http } = setup();

    const request = send(api, http, {
      page: 2, customerName: 'acme', status: 'paid', createdFrom: '2026-11-01', createdTo: '2026-11-30',
    });

    expect(request.params.keys().sort()).toEqual(['createdFrom', 'createdTo', 'customerName', 'page', 'status']);
    expect(request.urlWithParams).toBe('/api/orders?page=2&customerName=acme&status=paid&createdFrom=2026-11-01&createdTo=2026-11-30');
  });

  it('SV-3: omits empty and whitespace-only values', () => {
    const { api, http } = setup();

    const request = send(api, http, { page: 1, customerName: '   ', status: '', createdFrom: '', createdTo: ' ' });

    expect(request.urlWithParams).toBe('/api/orders?page=1');
  });

  it('SV-4: percent-encodes +, &, %, # and spaces in a value', () => {
    const { api, http } = setup();

    const request = send(api, http, {
      page: 1, customerName: 'a+b & 50%', status: 'paid', createdFrom: '2026-11-01', createdTo: '',
    });
    expect(request.urlWithParams).toBe('/api/orders?page=1&customerName=a%2Bb%20%26%2050%25&status=paid&createdFrom=2026-11-01');

    const hash = send(api, http, { page: 1, ...NO_FILTERS, customerName: 'a#b' });
    expect(hash.urlWithParams).toContain('customerName=a%23b');
  });

  it('SV-5: uses API_BASE_URL', () => {
    const { api, http } = setup('https://api.example.com/v1');

    const request = send(api, http, { page: 1, ...NO_FILTERS });

    expect(request.url).toBe('https://api.example.com/v1/orders');
  });

  it('SV-6: sends the request with cache no-store', () => {
    const { api, http } = setup();

    const request = send(api, http, { page: 1, ...NO_FILTERS, customerName: 'acme' });

    expect(request.cache).toBe('no-store');
  });
});

describe('OrdersApiService.create', () => {
  const REQUEST: CreateOrderRequest = { customerName: 'Secret Person', totalAmount: 1250.5, currency: 'EUR' };

  function setup(apiBase?: string) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...(apiBase === undefined ? [] : [{ provide: API_BASE_URL, useValue: apiBase }]),
      ],
    });
    return { api: TestBed.inject(OrdersApiService), http: TestBed.inject(HttpTestingController) };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('SV-7: sends one POST to the orders URL with a JSON body of exactly customerName, totalAmount and currency, and no query', () => {
    const { api, http } = setup();

    api.create(REQUEST).subscribe();

    const request = http.expectOne('/api/orders');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(REQUEST);
    expect(Object.keys(request.request.body as object).sort()).toEqual([...CREATE_ORDER_FIELDS].sort());
    expect(request.request.urlWithParams).toBe('/api/orders');
    expect(request.request.urlWithParams).not.toContain('Secret');
    request.flush({});
  });

  it('SV-8: uses API_BASE_URL', () => {
    const { api, http } = setup('https://api.example.com/v1');

    api.create(REQUEST).subscribe();

    http.expectOne('https://api.example.com/v1/orders').flush({});
  });

  it('SV-9: returns the response body as it came, and a failure goes to the caller once, with no second POST', () => {
    vi.useFakeTimers();
    try {
      const { api, http } = setup();
      const bodies: unknown[] = [];
      const errors: unknown[] = [];
      api.create(REQUEST).subscribe({ next: (body) => bodies.push(body), error: (failure: unknown) => errors.push(failure) });

      http.expectOne('/api/orders').flush('busy', { status: 503, statusText: 'Service Unavailable' });
      vi.advanceTimersByTime(600_000);

      expect(bodies).toEqual([]);
      expect(errors.length).toBe(1);
      http.expectNone(() => true);
    } finally {
      vi.useRealTimers();
    }
  });
});
