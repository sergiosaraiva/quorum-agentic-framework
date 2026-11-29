import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_BASE_URL } from '../../core/api-config';
import { NO_FILTERS, OrderListQuery } from './models';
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
