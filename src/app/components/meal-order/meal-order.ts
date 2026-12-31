import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { DialogService } from '../../services/dialog.service';
import { StudentContextService } from '../../services/student-context.service';
import { StudentSwitcher } from '../student-switcher/student-switcher';
import { apiErrorMessage } from '../../utils/api-error';
import { isBetaTester } from '../../utils/beta-tester';
import { todayTaipei } from '../../utils/date';

interface MealDay {
  date: string;
  weekday: number;
  item_name: string;
  price: number;
  note: string | null;
  status: 'ordered' | 'cancelled' | null;
  locked: boolean;
  editable: boolean;
  is_today: boolean;
}

interface Overview {
  student_id: number;
  student_name: string;
  student_number: string | null;
  grade: string | null;
  balance: number;
  today: string;
  cutoff_hour: number;
  cutoff_minute: number;
  days: MealDay[];
}

const WEEKDAYS = ['', '一', '二', '三', '四', '五', '六', '日'];
const DAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

@Component({
  selector: 'app-meal-order',
  imports: [CommonModule, FormsModule, RouterLink, StudentSwitcher],
  templateUrl: './meal-order.html',
})
export class MealOrder implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly dialog = inject(DialogService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly ctx = inject(StudentContextService);

  loading = signal(true);
  saving = signal(false);
  error = signal('');
  data = signal<Overview | null>(null);
  selectedDate = signal(todayTaipei());
  private unsub: (() => void) | null = null;

  weekDates = computed(() => this.buildWeek(this.selectedDate()));
  /** 日曆選到的那天；沒排品項就是 null，不顯示任何餐點資訊 */
  selectedDay = computed(() => this.dayOf(this.selectedDate()) ?? null);

  private localDate(dateStr: string): Date {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  private fmtLocal(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private buildWeek(dateStr: string): string[] {
    const base = this.localDate(dateStr);
    // 週一為一週第一天
    const offset = (base.getDay() + 6) % 7;
    const monday = new Date(base);
    monday.setDate(base.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return this.fmtLocal(d);
    });
  }

  weekDayName(dateStr: string): string {
    return DAY_NAMES[this.localDate(dateStr).getDay()];
  }

  weekDayNum(dateStr: string): number {
    return this.localDate(dateStr).getDate();
  }

  isSelected(dateStr: string): boolean {
    return dateStr === this.selectedDate();
  }

  isToday(dateStr: string): boolean {
    return dateStr === todayTaipei();
  }

  dayOf(dateStr: string): MealDay | undefined {
    return this.data()?.days.find((day) => day.date === dateStr);
  }

  selectDay(dateStr: string) {
    this.selectedDate.set(dateStr);
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/']);
  }

  isBetaTester(): boolean {
    return isBetaTester(this.auth.currentUser());
  }

  getInitial(name: string): string {
    return name?.charAt(0) || '?';
  }

  private avatarColors = [
    '#F44336', '#E91E63', '#9C27B0', '#673AB7', '#3F51B5',
    '#2196F3', '#0097A7', '#009688', '#4CAF50', '#8BC34A',
    '#FF9800', '#FF5722', '#795548', '#607D8B',
  ];

  getAvatarColor(name: string): string {
    let hash = 0;
    for (let i = 0; i < (name || '').length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return this.avatarColors[Math.abs(hash) % this.avatarColors.length];
  }

  pad2(n: number): string {
    return String(n).padStart(2, '0');
  }

  async ngOnInit() {
    await this.ctx.loadStudents();
    if (this.ctx.noStudents) {
      this.loading.set(false);
      return;
    }
    this.unsub = this.ctx.onStudentChange(() => this.load());
    await this.load();
  }

  ngOnDestroy() {
    this.unsub?.();
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await lastValueFrom(this.api.get<Overview>('/meals/my', this.ctx.param));
      this.data.set(res);
    } catch (err) {
      this.error.set(apiErrorMessage(err, '無法載入訂餐資料'));
    } finally {
      this.loading.set(false);
    }
  }

  dayLabel(date: string, weekday?: number): string {
    const [, m, d] = date.split('-');
    const w = weekday ?? (new Date(date + 'T00:00:00').getDay() || 7);
    return `${Number(m)}/${Number(d)}（週${WEEKDAYS[w]}）`;
  }

  statusLabel(day: MealDay): string {
    if (day.status === 'ordered') return '已訂餐';
    if (day.status === 'cancelled') return '已取消';
    return '未訂餐';
  }

  blockedLabel(day: MealDay): string {
    if (day.locked) return '老師已鎖定';
    const o = this.data();
    return `已過當日 ${o?.cutoff_hour ?? 16}:${this.pad2(o?.cutoff_minute ?? 0)}`;
  }

  async act(day: MealDay, action: 'order' | 'cancel') {
    const overview = this.data();
    if (!overview || this.saving()) return;
    const what = `${this.dayLabel(day.date, day.weekday)}「${day.item_name}」${day.price} 元`;
    const ok = await this.dialog.confirm(
      action === 'order' ? `確定要加訂 ${what}？` : `確定要取消 ${what} 的訂餐？`,
      action === 'order' ? '確認加訂' : '確認取消',
      action === 'order' ? '加訂' : '取消訂餐',
      '返回',
    );
    if (!ok) return;
    this.saving.set(true);
    try {
      await lastValueFrom(
        this.api.post('/meals/my/orders', {
          student_id: overview.student_id,
          date: day.date,
          action,
        }),
      );
      this.dialog.success(action === 'order' ? '已加訂' : '已取消');
      await this.load();
    } catch (err) {
      this.dialog.error(apiErrorMessage(err, '操作失敗'));
    } finally {
      this.saving.set(false);
    }
  }
}
