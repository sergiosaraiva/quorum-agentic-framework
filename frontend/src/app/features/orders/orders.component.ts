import { DOCUMENT, DatePipe, DecimalPipe, TitleCasePipe, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { EMPTY, Subject, catchError, defer, map, of, switchMap } from 'rxjs';
import {
  FILTER_KEYS,
  FilterKey,
  NO_FILTERS,
  ORDER_STATUSES,
  OrderListFilters,
  OrderListQuery,
  OrderResponse,
  OrderStatus,
  PagedResponse,
} from './models';
import { OrdersApiService } from './orders-api.service';
import { DISPLAY_LOCALE, FieldErrors, OrdersError, TOTAL_FORMAT, classifyOrdersError, isOrderPage, waitText } from './orders-response';

// Fixed UI constants (S3 Design R3, "Named UI constants"); not configuration. The locale and the total format are shared
// with the create form (`orders-response.ts`).
const COUNT_FORMAT = '1.0-0';
const CREATED_FORMAT = 'yyyy-MM-dd HH:mm';
const CREATED_TIME_ZONE = 'UTC';
const DATE_KEYS = ['createdFrom', 'createdTo'] as const;

// Exact microcopy (S2b UX, "Microcopy").
const TEXT_LOADING = 'Loading orders...';
const TEXT_NO_ORDERS = 'No orders yet.';
const TEXT_NO_MATCH = 'No orders match these filters.';
const TEXT_PAST_END = 'There are no orders on this page.';
const TEXT_FIELDS_SUMMARY = 'The search was not run. Fix the marked filters and search again.';
const TEXT_INCOMPLETE_DATE = 'Enter a full date, or clear the field.';
const TEXT_FAILED = 'Orders could not be loaded.';
const TEXT_UNAUTHENTICATED = 'You are not signed in, so orders cannot be shown.';
const TEXT_FORBIDDEN = 'You do not have permission to see orders.';
const TEXT_RATE_LIMITED = 'Too many requests were made.';
const TEXT_UNAVAILABLE = 'The service is temporarily unavailable.';

/** The one client-side error besides the server's (BQ-013): a date input the browser flags as incomplete. */
type ScreenError = OrdersError | { kind: 'incomplete-date'; fieldErrors: FieldErrors };

interface Shown {
  query: OrderListQuery;
  response: PagedResponse<OrderResponse>;
}

type Outcome = { kind: 'page'; query: OrderListQuery; response: PagedResponse<OrderResponse> } | { kind: 'error'; error: OrdersError };

type ResultKind = 'rows' | 'empty-unfiltered' | 'empty-filtered' | 'past-end';

interface AlertView {
  messages: readonly string[];
  tryAgain: boolean;
}

function blankToEmpty(value: string): string {
  return value.trim() === '' ? '' : value;
}

function hasFilter(filters: OrderListFilters): boolean {
  return FILTER_KEYS.some((key) => filters[key].trim() !== '');
}

function sameFilters(a: OrderListFilters, b: OrderListFilters): boolean {
  return FILTER_KEYS.every((key) => blankToEmpty(a[key]) === blankToEmpty(b[key]));
}

@Component({
  selector: 'app-orders',
  imports: [ReactiveFormsModule, DecimalPipe, DatePipe, TitleCasePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders.component.html',
  styleUrl: './orders.component.css',
})
export class OrdersComponent implements OnInit {
  private readonly api = inject(OrdersApiService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly requests = new Subject<OrderListQuery | null>();

  private readonly customerNameInput = viewChild.required<ElementRef<HTMLInputElement>>('customerNameInput');
  private readonly createdFromInput = viewChild.required<ElementRef<HTMLInputElement>>('createdFromInput');
  private readonly createdToInput = viewChild.required<ElementRef<HTMLInputElement>>('createdToInput');
  private readonly resultsHeading = viewChild.required<ElementRef<HTMLElement>>('resultsHeading');

  protected readonly statuses: readonly OrderStatus[] = ORDER_STATUSES;
  protected readonly locale = DISPLAY_LOCALE;
  protected readonly totalFormat = TOTAL_FORMAT;
  protected readonly countFormat = COUNT_FORMAT;
  protected readonly createdFormat = CREATED_FORMAT;
  protected readonly createdTimeZone = CREATED_TIME_ZONE;
  protected readonly captionId = 'orders-caption';

  protected readonly form = inject(NonNullableFormBuilder).group({
    customerName: '',
    status: '' as OrderStatus | '',
    createdFrom: '',
    createdTo: '',
  });

  /** The form as typed, not yet submitted. */
  private readonly typed = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  /** The query of the request sent last, or the one a rejected request fell back to (state model, "applied"). */
  private readonly applied = signal<OrderListQuery>({ page: 1, ...NO_FILTERS });
  /** The last successful answer with the query it answered. */
  private readonly shown = signal<Shown | null>(null);
  private readonly showRows = signal(false);
  protected readonly loading = signal(true);
  private readonly error = signal<ScreenError | null>(null);
  /**
   * Set by `refresh()` while a date input reports `badInput`. A page request or Try again keeps it while that input still
   * reports `badInput`, because its rows still ignore the date; a search (which cannot start while `badInput` is true) and
   * Clear filters end it, and a blur re-reads it (BQ-030).
   */
  private readonly incompleteDateKept = signal(false);

  /** Whether the applied query holds a filter (not the typed one): the create form says then that the list may not show a new order. */
  readonly filtersApplied = computed(() => hasFilter(this.applied()));

  private readonly result = computed<ResultKind | null>(() => {
    const shown = this.shown();
    if (!this.showRows() || shown === null) {
      return null;
    }
    const { items, page, totalCount } = shown.response;
    if (items.length > 0) {
      return 'rows';
    }
    if (page > 1 && totalCount > 0) {
      return 'past-end';
    }
    return hasFilter(shown.query) ? 'empty-filtered' : 'empty-unfiltered';
  });

  protected readonly emptyBox = computed(() => {
    const kind = this.result();
    return !this.loading() && kind !== null && kind !== 'rows' && kind !== 'empty-unfiltered' ? kind : null;
  });

  protected readonly rows = computed(() => (this.result() === 'rows' ? (this.shown()?.response.items ?? []) : []));

  protected readonly paging = computed(() => {
    const shown = this.shown();
    if (this.result() !== 'rows' || shown === null) {
      return null;
    }
    const { page, pageSize, totalCount } = shown.response;
    return {
      page,
      pageCount: Math.max(1, Math.ceil(totalCount / pageSize)),
      first: page <= 1,
      last: page * pageSize >= totalCount,
    };
  });

  protected readonly statusText = computed(() => {
    if (this.loading()) {
      return TEXT_LOADING;
    }
    const shown = this.shown();
    switch (this.result()) {
      case null:
        return '';
      case 'empty-unfiltered':
        return TEXT_NO_ORDERS;
      case 'empty-filtered':
        return TEXT_NO_MATCH;
      case 'past-end':
        return TEXT_PAST_END;
      case 'rows':
        return shown === null ? '' : this.countText(shown);
    }
  });

  protected readonly alert = computed<AlertView | null>(() => {
    const error = this.error();
    if (error === null) {
      return null;
    }
    switch (error.kind) {
      case 'fields':
        return { messages: [TEXT_FIELDS_SUMMARY, ...error.otherMessages], tryAgain: false };
      case 'incomplete-date':
        return { messages: [TEXT_FIELDS_SUMMARY], tryAgain: false };
      case 'request':
        return { messages: error.messages.length > 0 ? error.messages : [TEXT_FAILED], tryAgain: false };
      case 'rate-limited':
        return { messages: [`${TEXT_RATE_LIMITED} ${waitText(error.retryAfterSeconds)}, then try again.`], tryAgain: true };
      case 'unavailable':
        return { messages: [`${TEXT_UNAVAILABLE} ${waitText(error.retryAfterSeconds)}, then try again.`], tryAgain: true };
      case 'unauthenticated':
        return { messages: [TEXT_UNAUTHENTICATED], tryAgain: false };
      case 'forbidden':
        return { messages: [TEXT_FORBIDDEN], tryAgain: false };
      case 'failed':
        return { messages: [TEXT_FAILED], tryAgain: true };
    }
  });

  /** Messages per filter field, from a field-level 400 or the incomplete-date error. */
  protected readonly fieldMessages = computed<Partial<Record<FilterKey, string>>>(() => {
    const error = this.error();
    if (error === null || (error.kind !== 'fields' && error.kind !== 'incomplete-date')) {
      return {};
    }
    const messages: Partial<Record<FilterKey, string>> = {};
    for (const key of FILTER_KEYS) {
      const entries = error.fieldErrors[key];
      if (entries !== undefined && entries.length > 0) {
        messages[key] = entries.join(' ');
      }
    }
    return messages;
  });

  /** Typed filters differ from the applied ones, or a refresh kept an incomplete date (BQ-030); hidden while the alert says the search was not run (UXA-10, P-4). */
  protected readonly notApplied = computed(() => {
    const kind = this.error()?.kind;
    if (kind === 'fields' || kind === 'incomplete-date') {
      return false;
    }
    // A completed date fires an input event, so `typed()` changes and this re-runs with the DOM check below. A half-typed
    // date emptied by keyboard fires no event (the value is '' before and after), so `recheckIncompleteDate` runs on blur.
    return !sameFilters(this.typed(), this.applied()) || (this.incompleteDateKept() && this.hasIncompleteDate());
  });

  protected readonly showClear = computed(() => hasFilter(this.typed()) || hasFilter(this.applied()));

  constructor() {
    // switchMap cancels the older request, so the newest wins (criterion 14, WA-9). defer turns a synchronous throw while the
    // request is built (for example the URIError of a lone surrogate) into an error of the inner stream; catchError maps every
    // failure to an outcome, so the outer stream never ends. null is the cancel signal of the incomplete-date path (DR-10).
    this.requests
      .pipe(
        switchMap((query) =>
          query === null
            ? EMPTY
            : defer(() => this.api.list(query)).pipe(
                map((body): Outcome => (isOrderPage(body) ? { kind: 'page', query, response: body } : { kind: 'error', error: { kind: 'failed' } })),
                catchError((failure: unknown) => of<Outcome>({ kind: 'error', error: classifyOrdersError(failure) })),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((outcome) => this.receive(outcome));
  }

  ngOnInit(): void {
    this.send(this.applied());
  }

  /**
   * Requests page 1 again with the applied filters, never the typed ones, after the create form added an order (VS-001 R4,
   * OD-010: a new order lands at the top of page 1). It goes through `send`, so it supersedes a request in flight.
   */
  refresh(): void {
    // The reload clears the error and shows the loading state at once, which can remove the focused control (Try again, or
    // the empty-box buttons): then focus goes to Results, never to the body. Focus outside the list (the create form) stays.
    const focused = this.document.activeElement;
    if (focused !== null && this.host.contains(focused)) {
      this.afterRender(() => {
        const now = this.document.activeElement;
        if (now === null || now === this.document.body) {
          this.restoreFocusIfLost(focused);
        }
      });
    }
    // An incomplete date is a DOM state that the reload does not apply: keep the "not applied yet" hint while it lasts (BQ-030).
    const incompleteDate = this.hasIncompleteDate();
    this.send({ ...this.applied(), page: 1 });
    this.incompleteDateKept.set(incompleteDate);
  }

  /**
   * Blur of a date input: while the hint is kept for an incomplete date, read `badInput` again. Emptying a half-typed date
   * with the keyboard changes no value and fires neither `input` nor `change`, so no signal changed (BQ-030). Does nothing
   * when the hint is not kept, so a partial date never shows the hint by itself.
   */
  protected recheckIncompleteDate(): void {
    if (this.incompleteDateKept()) {
      this.incompleteDateKept.set(this.hasIncompleteDate());
    }
  }

  private hasIncompleteDate(): boolean {
    return DATE_KEYS.some((key) => this.dateInput(key).validity.badInput);
  }

  protected invalid(key: FilterKey): 'true' | null {
    return this.fieldMessages()[key] === undefined ? null : 'true';
  }

  /** The hint id (when the control has one) plus the error id while the field has an error. */
  protected describedBy(key: FilterKey, hintId: string | null): string | null {
    const ids = [hintId, this.fieldMessages()[key] === undefined ? null : `${key}-error`].filter((id) => id !== null);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  protected submit(): void {
    const flagged = DATE_KEYS.filter((key) => this.dateInput(key).validity.badInput);
    if (flagged.length > 0) {
      this.stopForIncompleteDate(flagged);
      return;
    }
    this.send({ page: 1, ...this.typed() });
  }

  protected clear(): void {
    this.afterRender(() => this.customerNameInput().nativeElement.focus());
    this.form.reset();
    this.incompleteDateKept.set(false);
    this.send({ page: 1, ...NO_FILTERS });
  }

  protected tryAgain(): void {
    this.afterRender(() => this.resultsHeading().nativeElement.focus());
    this.send(this.applied());
  }

  protected goToFirstPage(): void {
    const shown = this.shown();
    if (shown === null) {
      return;
    }
    this.afterRender(() => this.resultsHeading().nativeElement.focus());
    this.send({ ...shown.query, page: 1 });
  }

  protected previous(): void {
    this.turnPage(-1);
  }

  protected next(): void {
    this.turnPage(1);
  }

  /** Paging uses the query of the page shown, never edits typed but not submitted (criterion 25, WA-12). aria-disabled sends nothing (P-2). */
  private turnPage(step: -1 | 1): void {
    const shown = this.shown();
    const paging = this.paging();
    if (shown === null || paging === null || (step < 0 ? paging.first : paging.last)) {
      return;
    }
    this.send({ ...shown.query, page: shown.response.page + step });
  }

  private send(query: OrderListQuery): void {
    this.incompleteDateKept.update((kept) => kept && this.hasIncompleteDate());
    this.applied.set(query);
    this.loading.set(true);
    this.error.set(null);
    this.requests.next(query);
  }

  private stopForIncompleteDate(keys: readonly FilterKey[]): void {
    this.requests.next(null);
    this.loading.set(false);
    this.showRows.set(false);
    this.error.set({ kind: 'incomplete-date', fieldErrors: Object.fromEntries(keys.map((key) => [key, [TEXT_INCOMPLETE_DATE]])) });
    this.afterRender(() => this.focusFirstInvalid());
  }

  private receive(outcome: Outcome): void {
    // Read before the state changes: the focused element may be removed by this answer (UX-4).
    const focused = this.document.activeElement;
    this.loading.set(false);

    if (outcome.kind === 'page') {
      this.shown.set({ query: outcome.query, response: outcome.response });
      this.showRows.set(true);
      this.error.set(null);
      this.afterRender(() => this.restoreFocusIfLost(focused));
      return;
    }

    const error = outcome.error;
    this.error.set(error);
    switch (error.kind) {
      case 'fields':
        // Criterion 17, 27: the rejected filters are not applied; the last successful query stays applied.
        this.applied.set(this.shown()?.query ?? { page: 1, ...NO_FILTERS });
        this.showRows.set(false);
        this.afterRender(() => this.focusFirstInvalid());
        break;
      case 'request':
        // Criterion 18: rows and page number stay.
        this.applied.set(this.shown()?.query ?? { page: 1, ...NO_FILTERS });
        break;
      default:
        // 429, 503, 401, 403 and other failures: `applied` still holds the failed request, which Try again re-sends.
        this.showRows.set(false);
        this.afterRender(() => this.restoreFocusIfLost(focused));
    }
  }

  private countText(shown: Shown): string {
    const { page, pageSize, totalCount } = shown.response;
    const count = formatNumber(totalCount, DISPLAY_LOCALE, COUNT_FORMAT);
    const position = `Page ${formatNumber(page, DISPLAY_LOCALE, COUNT_FORMAT)} of ${formatNumber(Math.max(1, Math.ceil(totalCount / pageSize)), DISPLAY_LOCALE, COUNT_FORMAT)}.`;
    const noun = totalCount === 1 ? 'order' : 'orders';
    if (hasFilter(shown.query)) {
      return `${count} ${noun} ${totalCount === 1 ? 'matches' : 'match'} the filters. ${position}`;
    }
    return `${count} ${noun}. ${position}`;
  }

  private dateInput(key: (typeof DATE_KEYS)[number]): HTMLInputElement {
    return (key === 'createdFrom' ? this.createdFromInput() : this.createdToInput()).nativeElement;
  }

  /** Every focus move runs after the DOM reflects the new state (S3, "Focus mechanics"). */
  private afterRender(callback: () => void): void {
    afterNextRender(callback, { injector: this.injector });
  }

  private focusFirstInvalid(): void {
    this.host.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  private restoreFocusIfLost(focused: Element | null): void {
    if (focused !== null && !focused.isConnected) {
      this.resultsHeading().nativeElement.focus();
    }
  }
}
