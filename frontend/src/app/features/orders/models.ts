// Mirrors src/Api/Features/Orders/Dtos.cs; change both in the same PR.
export interface OrderResponse {
  id: string;
  customerName: string;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt: string;
}

// OrderResponse (Dtos.cs), field for field; checked by tests/Api.UnitTests/OrdersFrontendParityTests.cs. Keep it on one line.
export const ORDER_RESPONSE_FIELDS = ['id', 'customerName', 'totalAmount', 'currency', 'status', 'createdAt'] as const satisfies readonly (keyof OrderResponse)[];

// Compile-time only: the build fails when the interface has a field that the line above does not list.
type NoneLeft<T extends never> = T;
export type UnlistedOrderResponseFields = NoneLeft<Exclude<keyof OrderResponse, (typeof ORDER_RESPONSE_FIELDS)[number]>>;

// Mirrors CreateOrderRequest in src/Api/Features/Orders/Dtos.cs (BQ-017, BQ-025); change both in the same PR.
export interface CreateOrderRequest {
  customerName: string;
  totalAmount: number;
  currency: string;
}

// CreateOrderRequest (Dtos.cs), field for field, in declaration order; checked by tests/Api.UnitTests/OrdersFrontendParityTests.cs. Keep it on one line.
export const CREATE_ORDER_FIELDS = ['customerName', 'totalAmount', 'currency'] as const satisfies readonly (keyof CreateOrderRequest)[];
export type CreateOrderField = (typeof CREATE_ORDER_FIELDS)[number];

// Compile-time only: the build fails when the interface has a field that the line above does not list.
export type UnlistedCreateOrderFields = NoneLeft<Exclude<keyof CreateOrderRequest, CreateOrderField>>;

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
