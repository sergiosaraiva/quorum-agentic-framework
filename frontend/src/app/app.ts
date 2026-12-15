import { ChangeDetectionStrategy, Component } from '@angular/core';
import { OrderCreateComponent } from './features/orders/order-create.component';
import { OrdersComponent } from './features/orders/orders.component';

/**
 * The page: the create form above the list, as siblings (VS-001 R4, UXB-3). After a create, or a create of unknown outcome,
 * the list asks the server again for page 1 with its applied filters; the form learns from the list whether a filter is applied.
 */
@Component({
  selector: 'app-root',
  imports: [OrderCreateComponent, OrdersComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1>Orders (example)</h1>
      <app-order-create [filtersApplied]="orders.filtersApplied()" (created)="orders.refresh()" />
      <app-orders #orders />
    </main>
  `,
})
export class App {}
