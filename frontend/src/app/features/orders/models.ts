// Mirrors src/Api/Features/Orders/Dtos.cs; change both in the same PR.
export interface OrderResponse {
  id: string;
  customerName: string;
  totalAmount: number;
  status: string;
  createdAt: string;
}

export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

// OrderStatuses.All (Order.cs) and the OrderListFilter keys (Dtos.cs); checked by tests/Api.UnitTests/OrdersFrontendParityTests.cs. Keep each on one line.
export const ORDER_STATUSES = ['draft', 'placed', 'paid', 'shipped', 'closed'] as const;
export const FILTER_KEYS = ['customerName', 'status', 'createdFrom', 'createdTo'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type FilterKey = (typeof FILTER_KEYS)[number];

/** Filter parameters of the GET /api/orders list handler (OrdersEndpoints.cs); '' means no filter. */
export interface OrderListFilters {
  customerName: string;
  status: OrderStatus | '';
  createdFrom: string;
  createdTo: string;
}

export interface OrderListQuery extends OrderListFilters {
  page: number;
}

export const NO_FILTERS: Readonly<OrderListFilters> = { customerName: '', status: '', createdFrom: '', createdTo: '' };
