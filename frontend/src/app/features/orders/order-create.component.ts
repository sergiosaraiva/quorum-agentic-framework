import { formatNumber } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { defer } from 'rxjs';
import { CreateOrderField, CreateOrderRequest, OrderResponse } from './models';
import { CreateOutcome, classifyCreateError, classifyCreateSuccess } from './order-create-response';
import { OrdersApiService } from './orders-api.service';
import { DISPLAY_LOCALE, TOTAL_FORMAT, waitText } from './orders-response';

// Exact microcopy (VS-001 S2b UX, "Microcopy" and "Client checks").
const TEXT_SUBMITTING = 'Creating order...';
const TEXT_FILTER_SENTENCE = 'Filters are applied, so the list may not show it. Clear filters to see all orders.';
const TEXT_FIELDS_SUMMARY = 'The order was not created. Fix the marked fields and try again.';
const TEXT_NOT_CREATED = 'The order was not created.';
const TEXT_UNAUTHENTICATED = 'You are not signed in, so the order cannot be created.';
const TEXT_FORBIDDEN = 'You do not have permission to create orders.';
const TEXT_TOO_LARGE = 'The order was not created because the entries are too long. Shorten the customer name and try again.';
const TEXT_RATE_LIMITED = 'The order was not created. Too many requests were made.';
const TEXT_UNKNOWN = 'It is not known whether the order was created. Check the list before you try again, so it is not created twice.';
const TEXT_NAME_BLANK = 'Enter the customer name.';
const TEXT_CURRENCY_BLANK = 'Enter the currency code.';
const TEXT_TOTAL_BLANK = 'Enter the total.';
const TEXT_TOTAL_SHAPE = 'Enter the total as a number with up to 2 decimals, such as 1250.00.';

/** BQ-025: digits, then at most two decimals after a point, so the number is never rounded silently (BC-005). */
const TOTAL_SHAPE = /^\d+(\.\d{1,2})?$/;
/** The list shows a currency and its amount with a no-break space between them (S2b, "Currency in the list"). */
const NO_BREAK_SPACE = ' ';

type FieldMessages = Partial<Record<CreateOrderField, string>>;

interface AlertMessage {
  key: string;
  text: string;
}

interface FormValue {
  customerName: string;
  currency: string;
  totalAmount: string;
}

/** The four client checks of BQ-025, on submit only; name length, characters, currency shape and total range stay with the server. */
function clientErrors(value: FormValue): FieldMessages {
  const messages: FieldMessages = {};
  if (value.customerName.trim() === '') {
    messages.customerName = TEXT_NAME_BLANK;
  }
  if (value.currency.trim() === '') {
    messages.currency = TEXT_CURRENCY_BLANK;
  }
  const total = value.totalAmount.trim();
  if (total === '') {
    messages.totalAmount = TEXT_TOTAL_BLANK;
  } else if (!TOTAL_SHAPE.test(total)) {
    messages.totalAmount = TEXT_TOTAL_SHAPE;
  }
  return messages;
}

function successText(order: OrderResponse): string {
  const total = formatNumber(order.totalAmount, DISPLAY_LOCALE, TOTAL_FORMAT);
  return `Order created as a draft: ${order.customerName}, ${order.currency}${NO_BREAK_SPACE}${total}.`;
}

/**
 * The create-order form (VS-001 R4, BQ-016). It sends one POST per user submit and never another by itself (TQ-030, OD-041).
 * The typed name is held in memory only; it reaches no URL, storage, console or telemetry, and no error object is rendered
 * or logged (BQ-023, `frontend/CLAUDE.md`). The list is refreshed by the app shell on the `created` output.
 */
@Component({
  selector: 'app-order-create',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-create.component.html',
  styleUrl: './order-create.component.css',
})
export class OrderCreateComponent {
  private readonly api = inject(OrdersApiService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly customerNameInput = viewChild.required<ElementRef<HTMLInputElement>>('customerNameInput');

  /** Whether the list has a filter applied; the shell binds the list's `filtersApplied` here. */
  readonly filtersApplied = input(false);
  /** Emits after a success and after a failure of unknown outcome, so the list asks the server again (a GET, not a retry, UXB-4). */
  readonly created = output<void>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    customerName: '',
    currency: '',
    totalAmount: '',
  });

  /** One in-flight guard for the button and Enter; it is read and set in the same call, so a second submit event cannot pass. */
  protected readonly submitting = signal(false);
  protected readonly statusText = signal('');
  /** Each message carries a key that is new for every alert shown, so the paragraphs are re-created even when the text repeats. */
  protected readonly alertMessages = signal<readonly AlertMessage[]>([]);
  private alertRun = 0;
  protected readonly fieldMessages = signal<FieldMessages>({});

  protected invalid(key: CreateOrderField): 'true' | null {
    return this.fieldMessages()[key] === undefined ? null : 'true';
  }

  /** The hint id (when the control has one) plus the error id while the field has an error. */
  protected describedBy(key: CreateOrderField, hintId: string | null): string | null {
    const ids = [hintId, this.fieldMessages()[key] === undefined ? null : `new-${key}-error`].filter((id) => id !== null);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  protected submit(): void {
    if (this.submitting()) {
      return;
    }
    // A new submit starts: earlier messages, the invalid marks and the earlier success text go (S2b, "State matrix").
    this.fieldMessages.set({});
    this.alertMessages.set([]);
    this.statusText.set('');

    const value = this.form.getRawValue();
    const problems = clientErrors(value);
    if (Object.keys(problems).length > 0) {
      this.fieldMessages.set(problems);
      this.showAlert([TEXT_FIELDS_SUMMARY]);
      this.afterRender(() => this.focusFirstInvalid());
      return;
    }

    // The name and currency go as typed (the server trims and checks); the total is a JSON number (S2b, "Fields").
    const request: CreateOrderRequest = { customerName: value.customerName, totalAmount: Number(value.totalAmount.trim()), currency: value.currency };
    this.submitting.set(true);
    this.statusText.set(TEXT_SUBMITTING);
    // No retry operator and no timer: a failed POST is never sent again by the code (TQ-030). Both channels end in receive();
    // the failure is classified here and the error object goes no further, so it is never rendered or logged.
    defer(() => this.api.create(request))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (body) => this.receive(classifyCreateSuccess(body)),
        error: (failure: unknown) => this.receive(classifyCreateError(failure)),
      });
  }

  private receive(outcome: CreateOutcome): void {
    this.submitting.set(false);
    this.statusText.set('');
    switch (outcome.kind) {
      case 'created':
        this.statusText.set(this.withFilterSentence(successText(outcome.order)));
        this.form.reset();
        this.afterRender(() => this.customerNameInput().nativeElement.focus());
        this.created.emit();
        break;
      case 'fields': {
        const messages: FieldMessages = {};
        for (const [key, entries] of Object.entries(outcome.fieldErrors) as [CreateOrderField, readonly string[]][]) {
          messages[key] = entries.join(' ');
        }
        this.fieldMessages.set(messages);
        this.showAlert([TEXT_FIELDS_SUMMARY, ...outcome.otherMessages]);
        this.afterRender(() => this.focusFirstInvalid());
        break;
      }
      case 'request':
        this.showAlert([TEXT_NOT_CREATED, ...outcome.messages]);
        break;
      case 'unauthenticated':
        this.showAlert([TEXT_UNAUTHENTICATED]);
        break;
      case 'forbidden':
        this.showAlert([TEXT_FORBIDDEN]);
        break;
      case 'too-large':
        this.showAlert([TEXT_TOO_LARGE]);
        break;
      case 'rate-limited':
        this.showAlert([`${TEXT_RATE_LIMITED} ${waitText(outcome.retryAfterSeconds)}, then try again.`]);
        break;
      case 'rejected':
        this.showAlert([TEXT_NOT_CREATED]);
        break;
      case 'unknown':
        this.showAlert([this.withFilterSentence(TEXT_UNKNOWN)]);
        this.created.emit();
        break;
    }
  }

  /**
   * Shows the alert paragraphs with keys that no earlier alert used. Two failed submits in a row can set the same text in one
   * synchronous call; without new keys no node would change and a screen reader would announce nothing (UX-1).
   */
  private showAlert(texts: readonly string[]): void {
    this.alertRun += 1;
    this.alertMessages.set(texts.map((text, index) => ({ key: `${this.alertRun}-${index}`, text })));
  }

  /** Read when the answer arrives and kept in the text: the status stays unchanged until the next submit. */
  private withFilterSentence(text: string): string {
    return this.filtersApplied() ? `${text} ${TEXT_FILTER_SENTENCE}` : text;
  }

  /** Every focus move runs after the DOM reflects the new state. */
  private afterRender(callback: () => void): void {
    afterNextRender(callback, { injector: this.injector });
  }

  private focusFirstInvalid(): void {
    this.host.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }
}
