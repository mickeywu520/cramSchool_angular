import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { ApiService } from '../../../services/api.service';
import { DialogService } from '../../../services/dialog.service';
import { apiErrorMessage } from '../../../utils/api-error';

interface MealItem {
  id: number;
  name: string;
  price: number;
  note: string | null;
}

interface Branch {
  id: number;
  name: string;
  is_active: boolean;
  display_order: number;
}

interface GridMenu {
  item_id: number | null;
  item_name: string;
  price: number;
  note: string | null;
}

interface GridDay {
  date: string;
  day: number;
  weekday: number;
  locked: boolean;
  meal_balance: number;
  subtotal: number;
  menu: GridMenu | null;
}

interface GridStudent {
  id: number;
  name: string;
  order_weekdays: string;
  month_start_balance: number;
  current_balance: number;
  topup_this_month: number;
  orders: Record<string, 'ordered' | 'cancelled'>;
}

interface StudentCandidate {
  id: number;
  name: string;
  grade: string;
  in_roster: boolean;
}

interface Grid {
  branch_id: number;
  year: number;
  month: number;
  days: GridDay[];
  students: GridStudent[];
}

const WEEKDAYS = ['', '一', '二', '三', '四', '五', '六', '日'];
const MAX_ITEMS = 100;
// 每天欄寬：一次約可見 7 天，其餘左右滑動；更寬/更窄時改這裡
const DAY_COL_WIDTH = 96;

@Component({
  selector: 'app-admin-meals',
  imports: [FormsModule],
  templateUrl: './meals.html',
})
export class AdminMeals implements OnInit {
  private readonly api = inject(ApiService);
  private readonly dialog = inject(DialogService);

  tab = signal<'orders' | 'items'>('orders');
  error = signal('');
  gridScroll = viewChild<ElementRef<HTMLDivElement>>('gridScroll');

  todayStr = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  })();

  // 商家管理
  items = signal<MealItem[]>([]);
  itemsLoading = signal(false);
  itemModalOpen = signal(false);
  itemEditId = signal<number | null>(null);
  itemForm: { name: string; price: number | null; note: string } = { name: '', price: null, note: '' };
  readonly maxItems = MAX_ITEMS;

  // 學生訂餐
  branches = signal<Branch[]>([]);
  branchId = signal<number | null>(null);
  monthStr = signal('');
  grid = signal<Grid | null>(null);
  gridLoading = signal(false);
  saving = signal(false);
  cutoffHour = signal(16);
  cutoffMinute = signal(0);
  readonly cutoffHours = Array.from({ length: 24 }, (_, i) => i);
  readonly cutoffMinutes = Array.from({ length: 60 }, (_, i) => i);

  // 加入學生 modal
  rosterOpen = signal(false);
  rosterQuery = '';
  rosterResults = signal<StudentCandidate[]>([]);
  rosterLoading = signal(false);
  rosterSelected = signal<StudentCandidate | null>(null);

  // 加值 modal
  topupOpen = signal(false);
  topupStudent = signal<GridStudent | null>(null);
  topupForm: { amount: number | null; note: string } = { amount: null, note: '' };

  totals = computed(() => {
    const g = this.grid();
    const map: Record<string, { amount: number; count: number }> = {};
    if (!g) return map;
    for (const d of g.days) map[d.date] = { amount: 0, count: 0 };
    for (const s of g.students) {
      for (const d of g.days) {
        if (s.orders[d.date] !== 'ordered' || !d.menu) continue;
        map[d.date].amount += d.menu.price;
        map[d.date].count += 1;
      }
    }
    return map;
  });

  async ngOnInit() {
    const now = new Date();
    this.monthStr.set(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    await Promise.all([this.loadItems(), this.loadBranches(), this.loadSettings()]);
    if (this.branchId() != null) await this.loadGrid();
  }

  setTab(tab: 'orders' | 'items') {
    this.tab.set(tab);
    this.error.set('');
  }

  weekdayLabel(n: number): string {
    return WEEKDAYS[n] || '';
  }

  pad2(n: number): string {
    return String(n).padStart(2, '0');
  }

  dayLabel(date: string): string {
    const [, m, d] = date.split('-');
    return `${Number(m)}/${Number(d)}`;
  }

  isToday(date: string): boolean {
    return date === this.todayStr;
  }

  /** 預設把「今天」那欄捲到最左邊可見位置（今天不在本月就從 1 號開始）。 */
  private scrollToToday() {
    const el = this.gridScroll()?.nativeElement;
    const g = this.grid();
    if (!el || !g) return;
    const idx = g.days.findIndex((d) => d.date === this.todayStr);
    el.scrollLeft = idx > 0 ? idx * DAY_COL_WIDTH : 0;
  }

  dayAmount(date: string): number {
    return this.totals()[date]?.amount ?? 0;
  }

  dayCount(date: string): number {
    return this.totals()[date]?.count ?? 0;
  }

  // ── 商家管理 ──

  async loadItems() {
    this.itemsLoading.set(true);
    try {
      this.items.set(await lastValueFrom(this.api.get<MealItem[]>('/meals/admin/items')));
    } catch (err) {
      this.error.set(apiErrorMessage(err, '無法載入商家品項'));
    } finally {
      this.itemsLoading.set(false);
    }
  }

  openItemModal(item?: MealItem) {
    this.error.set('');
    if (item) {
      this.itemEditId.set(item.id);
      this.itemForm = { name: item.name, price: item.price, note: item.note || '' };
    } else {
      if (this.items().length >= MAX_ITEMS) {
        this.dialog.error(`品項最多 ${MAX_ITEMS} 筆`);
        return;
      }
      this.itemEditId.set(null);
      this.itemForm = { name: '', price: null, note: '' };
    }
    this.itemModalOpen.set(true);
  }

  async saveItem() {
    const name = (this.itemForm.name || '').trim();
    const price = this.itemForm.price;
    if (!name) {
      this.error.set('請輸入品項名稱');
      return;
    }
    if (price == null || price < 0 || !Number.isInteger(Number(price))) {
      this.error.set('請輸入正確金額');
      return;
    }
    this.saving.set(true);
    try {
      const body = { name, price: Number(price), note: (this.itemForm.note || '').trim() || null };
      if (this.itemEditId() != null) {
        await lastValueFrom(this.api.put(`/meals/admin/items/${this.itemEditId()}`, body));
      } else {
        await lastValueFrom(this.api.post('/meals/admin/items', body));
      }
      this.itemModalOpen.set(false);
      await this.loadItems();
      this.dialog.success('品項已儲存');
    } catch (err) {
      this.error.set(apiErrorMessage(err, '儲存失敗'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteItem(item: MealItem) {
    const ok = await this.dialog.confirm(`確定刪除「${item.name} $${item.price}」？`, '刪除品項', '刪除', '取消');
    if (!ok) return;
    try {
      await lastValueFrom(this.api.delete(`/meals/admin/items/${item.id}`));
      await this.loadItems();
      this.dialog.success('品項已刪除');
    } catch (err) {
      this.error.set(apiErrorMessage(err, '刪除失敗'));
    }
  }

  // ── 學生訂餐 ──

  async loadBranches() {
    try {
      const list = await lastValueFrom(this.api.get<Branch[]>('/admin/branches'));
      this.branches.set(list || []);
      if (list?.length && this.branchId() == null) {
        const active = list.find((b) => b.is_active) || list[0];
        this.branchId.set(active.id);
      }
    } catch (err) {
      this.error.set(apiErrorMessage(err, '無法載入教室資料'));
    }
  }

  async loadSettings() {
    try {
      const res = await lastValueFrom(
        this.api.get<{ cutoff_hour: number; cutoff_minute: number }>('/meals/admin/settings'),
      );
      this.cutoffHour.set(res.cutoff_hour);
      this.cutoffMinute.set(res.cutoff_minute);
    } catch (err) {
      this.error.set(apiErrorMessage(err, '無法載入訂餐設定'));
    }
  }

  async saveCutoff(hour: number, minute: number) {
    this.cutoffHour.set(Number(hour));
    this.cutoffMinute.set(Number(minute));
    try {
      await lastValueFrom(
        this.api.put('/meals/admin/settings', {
          hour: Number(hour),
          minute: Number(minute),
        }),
      );
      this.dialog.success(`家長異動截止時間已設為 ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '儲存截止時間失敗'));
      await this.loadSettings();
    }
  }

  async loadGrid(silent = false) {
    const branchId = this.branchId();
    const monthStr = this.monthStr();
    if (branchId == null || !monthStr) return;
    const [year, month] = monthStr.split('-').map(Number);
    if (!silent) this.gridLoading.set(true);
    this.error.set('');
    try {
      const g = await lastValueFrom(
        this.api.get<Grid>('/meals/admin/grid', { branch_id: branchId, year, month }),
      );
      this.grid.set(g);
      if (!silent) setTimeout(() => this.scrollToToday());
    } catch (err) {
      this.error.set(apiErrorMessage(err, '無法載入訂餐表'));
    } finally {
      if (!silent) this.gridLoading.set(false);
    }
  }

  // ── 加入學生到訂餐名單 ──

  openAddStudent() {
    this.rosterQuery = '';
    this.rosterSelected.set(null);
    this.rosterResults.set([]);
    this.rosterOpen.set(true);
    this.loadCandidates();
  }

  onRosterQueryChange(value: string) {
    this.rosterQuery = value;
    this.rosterSelected.set(null);
    this.loadCandidates();
  }

  async loadCandidates() {
    const branchId = this.grid()?.branch_id ?? this.branchId();
    if (branchId == null) return;
    this.rosterLoading.set(true);
    try {
      this.rosterResults.set(
        await lastValueFrom(
          this.api.get<StudentCandidate[]>('/meals/admin/students', {
            branch_id: branchId,
            q: this.rosterQuery,
          }),
        ),
      );
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '搜尋學生失敗'));
    } finally {
      this.rosterLoading.set(false);
    }
  }

  selectCandidate(c: StudentCandidate) {
    if (c.in_roster) return;
    this.rosterSelected.set(c);
  }

  async confirmAddStudent() {
    const c = this.rosterSelected();
    const branchId = this.grid()?.branch_id ?? this.branchId();
    if (!c || branchId == null || this.saving()) return;
    this.saving.set(true);
    try {
      await lastValueFrom(
        this.api.post('/meals/admin/roster', { branch_id: branchId, student_id: c.id }),
      );
      this.rosterOpen.set(false);
      this.dialog.success(`已加入 ${c.name}`);
      await this.loadGrid(true);
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '加入學生失敗'));
    } finally {
      this.saving.set(false);
    }
  }

  async setMenu(day: GridDay, itemId: number | null | string) {
    const branchId = this.grid()?.branch_id ?? this.branchId();
    if (branchId == null || this.saving()) return;
    this.saving.set(true);
    try {
      if (itemId === '' || itemId == null) {
        if (day.menu) {
          await lastValueFrom(
            this.api.delete('/meals/admin/menu', { branch_id: branchId, date: day.date }),
          );
        }
      } else {
        await lastValueFrom(
          this.api.put('/meals/admin/menu', { branch_id: branchId, date: day.date, item_id: Number(itemId) }),
        );
      }
      await this.loadGrid(true);
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '設定品項失敗'));
    } finally {
      this.saving.set(false);
    }
  }

  async toggleLock(day: GridDay) {
    const branchId = this.grid()?.branch_id ?? this.branchId();
    if (branchId == null || this.saving()) return;
    this.saving.set(true);
    try {
      await lastValueFrom(
        this.api.put('/meals/admin/locks', { branch_id: branchId, date: day.date, locked: !day.locked }),
      );
      await this.loadGrid(true);
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '切換鎖定失敗'));
    } finally {
      this.saving.set(false);
    }
  }

  cellStatus(student: GridStudent, day: GridDay): 'ordered' | 'cancelled' | null {
    return student.orders[day.date] ?? null;
  }

  async cycleCell(student: GridStudent, day: GridDay) {
    if (!day.menu || this.saving()) return;
    const current = this.cellStatus(student, day);
    const next = current === 'ordered' ? 'cancelled' : current === 'cancelled' ? null : 'ordered';
    this.saving.set(true);
    try {
      await lastValueFrom(
        this.api.put('/meals/admin/orders', {
          student_id: student.id,
          date: day.date,
          status: next,
          branch_id: this.grid()?.branch_id ?? this.branchId(),
        }),
      );
      await this.loadGrid(true);
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '修改訂餐失敗'));
    } finally {
      this.saving.set(false);
    }
  }

  openTopup(student: GridStudent) {
    this.topupStudent.set(student);
    this.topupForm = { amount: null, note: '' };
    this.topupOpen.set(true);
  }

  async saveTopup() {
    const student = this.topupStudent();
    const amount = this.topupForm.amount;
    if (!student) return;
    if (amount == null || Number(amount) <= 0 || !Number.isInteger(Number(amount))) {
      this.dialog.error('請輸入正確的加值金額');
      return;
    }
    this.saving.set(true);
    try {
      await lastValueFrom(
        this.api.post('/meals/admin/topups', {
          student_id: student.id,
          amount: Number(amount),
          note: (this.topupForm.note || '').trim() || null,
        }),
      );
      this.topupOpen.set(false);
      await this.loadGrid(true);
      this.dialog.success('已加值');
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '加值失敗'));
    } finally {
      this.saving.set(false);
    }
  }
}
