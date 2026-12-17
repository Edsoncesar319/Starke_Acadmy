import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminPurchase, AdminService } from '../services/admin.service';
import { PaymentReceiptData, printPaymentReceipt, purchaseToReceiptData } from '../utils/payment-receipt.util';

const RECEIVABLE_STATUSES = new Set(['pending', 'approved', 'in_process', 'in_mediation']);

@Component({
  selector: 'app-finance',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  template: `
    <section class="page-section space-y-6">
      <header class="panel flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p class="text-sm font-semibold uppercase tracking-[0.16em] text-gold-400">Financeiro</p>
          <h1 class="mt-2 text-2xl font-semibold text-slate-100">Pagamentos e recebimentos</h1>
          <p class="mt-2 text-sm text-slate-400">Acompanhe valores recebidos, pendências e comprovantes.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-outline" (click)="loadPurchases()" [disabled]="loading()">
            {{ loading() ? 'Atualizando...' : 'Atualizar' }}
          </button>
          <a routerLink="/admin/dashboard" class="btn-outline">Voltar ao painel</a>
        </div>
      </header>

      @if (error()) {
        <div role="alert" class="rounded-lg border border-red-400/30 bg-red-900/20 px-4 py-3 text-sm text-red-300">
          {{ error() }}
        </div>
      }

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article class="panel">
          <p class="text-sm text-slate-400">Recebido hoje</p>
          <p class="mt-2 text-2xl font-semibold text-emerald-300">{{ dailyRevenue() | currency:'BRL':'symbol':'1.2-2':'pt-BR' }}</p>
          <p class="mt-1 text-xs text-slate-500">{{ todayPaidCount() }} pagamento(s) confirmado(s)</p>
        </article>
        <article class="panel">
          <p class="text-sm text-slate-400">Recebido neste mês</p>
          <p class="mt-2 text-2xl font-semibold text-gold-300">{{ monthlyRevenue() | currency:'BRL':'symbol':'1.2-2':'pt-BR' }}</p>
          <p class="mt-1 text-xs text-slate-500">{{ monthPaidCount() }} pagamento(s) confirmado(s)</p>
        </article>
        <article class="panel">
          <p class="text-sm text-slate-400">Total recebido</p>
          <p class="mt-2 text-2xl font-semibold text-slate-100">{{ totalRevenue() | currency:'BRL':'symbol':'1.2-2':'pt-BR' }}</p>
          <p class="mt-1 text-xs text-slate-500">{{ paidPurchases().length }} pagamento(s) confirmado(s)</p>
        </article>
        <article class="panel">
          <p class="text-sm text-slate-400">A receber</p>
          <p class="mt-2 text-2xl font-semibold text-amber-300">{{ receivableAmount() | currency:'BRL':'symbol':'1.2-2':'pt-BR' }}</p>
          <p class="mt-1 text-xs text-slate-500">{{ receivableCount() }} pagamento(s) aguardando confirmação</p>
        </article>
      </div>

      <article class="panel">
        <div class="mb-5">
          <h2 class="text-lg font-semibold text-gold-300">Movimentações</h2>
          <p class="mt-1 text-sm text-slate-400">Os recebimentos são contabilizados pela data de confirmação.</p>
        </div>

        <div class="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label class="text-sm text-slate-300">
            De
            <input type="date" [(ngModel)]="fromDate" class="mt-1 w-full rounded-lg border border-gold-500/20 bg-obsidian-800 px-3 py-2 text-slate-100" />
          </label>
          <label class="text-sm text-slate-300">
            Até
            <input type="date" [(ngModel)]="toDate" class="mt-1 w-full rounded-lg border border-gold-500/20 bg-obsidian-800 px-3 py-2 text-slate-100" />
          </label>
          <label class="text-sm text-slate-300">
            Status
            <select [(ngModel)]="statusFilter" class="mt-1 w-full rounded-lg border border-gold-500/20 bg-obsidian-800 px-3 py-2 text-slate-100">
              <option value="all">Todos</option>
              <option value="paid">Pago</option>
              <option value="receivable">A receber</option>
              <option value="cancelled">Cancelado/recusado</option>
            </select>
          </label>
          <label class="text-sm text-slate-300">
            Buscar aluno ou curso
            <input type="search" [(ngModel)]="searchTerm" placeholder="Nome, e-mail ou curso" class="mt-1 w-full rounded-lg border border-gold-500/20 bg-obsidian-800 px-3 py-2 text-slate-100 placeholder:text-slate-500" />
          </label>
        </div>

        @if (loading() && purchases().length === 0) {
          <p class="py-8 text-center text-sm text-slate-400">Carregando movimentações...</p>
        } @else if (filteredPurchases.length === 0) {
          <p class="rounded-lg border border-gold-500/15 bg-obsidian-800/60 px-4 py-8 text-center text-sm text-slate-400">
            Nenhuma movimentação encontrada para os filtros selecionados.
          </p>
        } @else {
          <div class="table-wrap">
            <table class="min-w-[900px]">
              <thead class="sticky top-0 bg-obsidian-800 text-left text-xs uppercase tracking-wide text-gold-300">
                <tr>
                  <th class="px-4 py-3">Data</th>
                  <th class="px-4 py-3">Aluno</th>
                  <th class="px-4 py-3">Curso</th>
                  <th class="px-4 py-3">Pagamento</th>
                  <th class="px-4 py-3 text-right">Valor</th>
                  <th class="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                @for (purchase of filteredPurchases; track purchase.id) {
                  <tr class="border-t border-gold-500/10 transition hover:bg-gold-500/5">
                    <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-300">
                      {{ dateFor(purchase) | date:'dd/MM/yyyy HH:mm' }}
                    </td>
                    <td class="px-4 py-3">
                      <p class="font-medium text-slate-100">{{ purchase.user_name }}</p>
                      <p class="text-xs text-slate-400">{{ purchase.user_email }}</p>
                    </td>
                    <td class="px-4 py-3 text-sm text-slate-300">{{ purchase.course_title }}</td>
                    <td class="px-4 py-3">
                      <span class="rounded-full border px-2.5 py-1 text-xs font-medium" [class]="statusClass(purchase.status)">
                        {{ statusLabel(purchase.status) }}
                      </span>
                      <p class="mt-1 text-xs text-slate-500">{{ purchase.provider }}</p>
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-100">
                      {{ purchase.amount_cents / 100 | currency:(purchase.currency || 'BRL'):'symbol':'1.2-2':'pt-BR' }}
                    </td>
                    <td class="px-4 py-3 text-right">
                      <div class="flex justify-end gap-2">
                        @if (canConfirm(purchase)) {
                          <button
                            type="button"
                            class="btn-success"
                            [disabled]="confirmingId() === purchase.id"
                            (click)="confirmPayment(purchase)"
                          >
                            {{ confirmingId() === purchase.id ? 'Confirmando...' : 'Confirmar' }}
                          </button>
                        }
                        @if (purchase.status === 'paid') {
                          <button type="button" class="btn-outline" (click)="printReceipt(purchase)">Comprovante</button>
                        }
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="mt-3 text-xs text-slate-500">{{ filteredPurchases.length }} movimentação(ões)</p>
        }
      </article>
    </section>
  `,
})
export class FinanceComponent implements OnInit, OnDestroy {
  private readonly admin = inject(AdminService);
  private refreshTimer?: ReturnType<typeof setInterval>;
  private static readonly REFRESH_MS = 8000;
  readonly purchases = signal<AdminPurchase[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmingId = signal<number | null>(null);
  fromDate = '';
  toDate = '';
  statusFilter = 'all';
  searchTerm = '';

  readonly paidPurchases = computed(() => this.purchases().filter((purchase) => purchase.status === 'paid'));
  readonly dailyRevenue = computed(() =>
    this.sumAmounts(
      this.paidPurchases().filter(
        (purchase) => this.dateKey(this.paymentDate(purchase)) === this.dateKey(new Date()),
      ),
    ),
  );
  readonly monthlyRevenue = computed(() => {
    const now = new Date();
    return this.sumAmounts(
      this.paidPurchases().filter((purchase) => {
        const date = this.paymentDate(purchase);
        return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
      }),
    );
  });
  readonly totalRevenue = computed(() => this.sumAmounts(this.paidPurchases()));
  readonly todayPaidCount = computed(
    () =>
      this.paidPurchases().filter(
        (purchase) => this.dateKey(this.paymentDate(purchase)) === this.dateKey(new Date()),
      ).length,
  );
  readonly monthPaidCount = computed(() => {
    const now = new Date();
    return this.paidPurchases().filter((purchase) => {
      const date = this.paymentDate(purchase);
      return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    }).length;
  });
  readonly receivablePurchases = computed(() => this.purchases().filter((purchase) => RECEIVABLE_STATUSES.has(purchase.status)));
  readonly receivableAmount = computed(() => this.sumAmounts(this.receivablePurchases()));
  readonly receivableCount = computed(() => this.receivablePurchases().length);
  get filteredPurchases(): AdminPurchase[] {
    const from = this.fromDate;
    const to = this.toDate;
    const status = this.statusFilter;
    const search = this.searchTerm.trim().toLocaleLowerCase('pt-BR');

    return this.purchases().filter((purchase) => {
      const date = this.dateKey(this.paymentDate(purchase));
      if (from && date < from) return false;
      if (to && date > to) return false;
      if (status === 'paid' && purchase.status !== 'paid') return false;
      if (status === 'receivable' && !RECEIVABLE_STATUSES.has(purchase.status)) return false;
      if (status === 'cancelled' && !['cancelled', 'rejected'].includes(purchase.status)) return false;
      if (
        search &&
        !`${purchase.user_name} ${purchase.user_email} ${purchase.course_title}`
          .toLocaleLowerCase('pt-BR')
          .includes(search)
      ) {
        return false;
      }
      return true;
    });
  }

  ngOnInit(): void {
    void this.loadPurchases();
    this.refreshTimer = setInterval(() => {
      void this.loadPurchases();
    }, FinanceComponent.REFRESH_MS);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }
  }

  async loadPurchases(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.purchases.set(await this.admin.loadFinancePurchases());
    } catch {
      this.error.set('Não foi possível carregar as movimentações financeiras. Tente novamente.');
    } finally {
      this.loading.set(false);
    }
  }

  async confirmPayment(purchase: AdminPurchase): Promise<void> {
    const confirmed = window.confirm(
      `Confirmar o recebimento de ${this.formatMoney(purchase.amount_cents, purchase.currency)} para "${purchase.course_title}"?`,
    );
    if (!confirmed) return;

    this.confirmingId.set(purchase.id);
    try {
      const success = await this.admin.confirmPurchasePayment(purchase.id);
      if (success) await this.loadPurchases();
      else this.error.set(this.admin.error() ?? 'Não foi possível confirmar o recebimento.');
    } finally {
      this.confirmingId.set(null);
    }
  }

  async printReceipt(purchase: AdminPurchase): Promise<void> {
    const data: PaymentReceiptData = purchaseToReceiptData(
      purchase,
      { name: purchase.user_name, email: purchase.user_email },
      purchase.course_title,
    );
    const opened = await printPaymentReceipt(data);
    if (!opened) this.error.set('O navegador bloqueou a janela do comprovante. Permita pop-ups e tente novamente.');
  }

  dateFor(purchase: AdminPurchase): Date {
    return this.paymentDate(purchase);
  }

  canConfirm(purchase: AdminPurchase): boolean {
    return RECEIVABLE_STATUSES.has(purchase.status);
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = {
      paid: 'Pago',
      approved: 'Aprovado',
      pending: 'Pendente',
      in_process: 'Processando',
      in_mediation: 'Em mediação',
      cancelled: 'Cancelado',
      rejected: 'Recusado',
    };
    return labels[status] ?? status;
  }

  statusClass(status: string): string {
    if (status === 'paid') return 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300';
    if (RECEIVABLE_STATUSES.has(status)) return 'border-amber-400/30 bg-amber-500/10 text-amber-300';
    return 'border-slate-500/30 bg-slate-500/10 text-slate-300';
  }

  private sumAmounts(purchases: AdminPurchase[]): number {
    return purchases.reduce((sum, purchase) => sum + purchase.amount_cents, 0) / 100;
  }

  private paymentDate(purchase: AdminPurchase): Date {
    const value = purchase.status === 'paid' ? purchase.paid_at ?? purchase.created_at : purchase.created_at;
    return this.parseUtcDate(value);
  }

  private parseUtcDate(value: string): Date {
    const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
    return new Date(hasTimezone ? value : `${value}Z`);
  }

  private dateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private formatMoney(amountCents: number, currency: string): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currency || 'BRL' }).format(
      amountCents / 100,
    );
  }
}
