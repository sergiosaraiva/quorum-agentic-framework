import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../core/api-config';
import { CreateOrderRequest, FILTER_KEYS, OrderListQuery, OrderResponse, PagedResponse } from './models';

/** Resource path under the API base URL (a protocol constant, not configuration). */
const ORDERS_PATH = '/orders';

@Injectable({ providedIn: 'root' })
export class OrdersApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /**
   * Lists orders. Sends `page` always and each filter only when non-blank, as typed (the server trims and validates,
   * OD-021, criterion 17). `pageSize` is never sent (WA-5). The request opts out of the browser HTTP cache because its URL
   * can carry a customer name (SEC-001, TQ-025, criterion 29). Errors are not caught here.
   */
  list(query: OrderListQuery): Observable<PagedResponse<OrderResponse>> {
    let params = new HttpParams().set('page', query.page);
    for (const key of FILTER_KEYS) {
      if (query[key].trim() !== '') {
        params = params.set(key, query[key]);
      }
    }
    return this.http.get<PagedResponse<OrderResponse>>(`${this.baseUrl}${ORDERS_PATH}`, { params, cache: 'no-store' });
  }

  /**
   * Creates an order: one POST with a JSON body, never retried (TQ-030, OD-041: no idempotency, so a repeat creates a second
   * draft). The name travels only in the body, never in the URL (BQ-023). The answer is not trusted: the caller checks the
   * shape (`order-create-response.ts`). Errors are not caught here.
   */
  create(request: CreateOrderRequest): Observable<OrderResponse> {
    return this.http.post<OrderResponse>(`${this.baseUrl}${ORDERS_PATH}`, request);
  }
}
