import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../services/api.service';
import { apiErrorMessage } from '../../../utils/api-error';

interface PunchEvent {
  id: number;
  occurred_at: string | null;
  classroom: string | null;
  event_code: string | null;
}

interface StudentPunch {
  student_id: number;
  student_name: string;
  punch_count: number;
  first_punch: string | null;
  last_punch: string | null;
}

interface CourseGroup {
  course_id: number;
  course_name: string;
  start_time: string | null;
  end_time: string | null;
  students: StudentPunch[];
}

interface BranchGroup {
  branch: string;
  courses: CourseGroup[];
}

interface CalendarCell {
  date: string | null;
  day: number;
}

const EVENT_CODE_LABEL: Record<string, string> = {
  M11: '一般刷卡',
  M108: '人臉辨識',
  M03: '無效卡',
  M24: '開機',
  MANUAL: '手動補登',
};

const pad = (n: number) => String(n).padStart(2, '0');

function localDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

@Component({
  selector: 'app-admin-attendance',
  imports: [FormsModule],
  templateUrl: './attendance.html',
})
export class AdminAttendance implements OnInit {
  readonly weekdays = ['日', '一', '二', '三', '四', '五', '六'];

  selectedDate = signal(localDateStr(new Date()));
  viewYear = signal(new Date().getFullYear());
  viewMonth = signal(new Date().getMonth() + 1);

  overview = signal<BranchGroup[]>([]);
  loading = signal(false);
  error = signal('');

  openBranch = signal<string | null>(null);
  openCourse = signal<number | null>(null);
  openStudent = signal<number | null>(null);
  punches = signal<PunchEvent[]>([]);
  punchLoading = signal(false);
  manualTime = signal('');
  manualSaving = signal(false);
  manualError = signal('');

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.load();
  }

  load() {
    this.openBranch.set(null);
    this.openCourse.set(null);
    this.openStudent.set(null);
    this.punches.set([]);
    this.fetchOverview();
  }

  private fetchOverview() {
    this.loading.set(true);
    this.error.set('');
    this.api
      .get<BranchGroup[]>('/attendance/overview', { punch_date: this.selectedDate() })
      .subscribe({
        next: (groups) => {
          this.overview.set(groups);
          this.loading.set(false);
        },
        error: (e) => {
          this.error.set(apiErrorMessage(e, '無法載入打卡紀錄'));
          this.overview.set([]);
          this.loading.set(false);
        },
      });
  }

  // ── 月曆 ──

  changeMonth(delta: number) {
    const d = new Date(this.viewYear(), this.viewMonth() - 1 + delta, 1);
    this.viewYear.set(d.getFullYear());
    this.viewMonth.set(d.getMonth() + 1);
  }

  monthCells(): CalendarCell[] {
    const year = this.viewYear();
    const month = this.viewMonth();
    const lead = new Date(year, month - 1, 1).getDay();
    const days = new Date(year, month, 0).getDate();
    const cells: CalendarCell[] = [];
    for (let i = 0; i < lead; i++) cells.push({ date: null, day: 0 });
    for (let d = 1; d <= days; d++) {
      cells.push({ date: `${year}-${pad(month)}-${pad(d)}`, day: d });
    }
    while (cells.length % 7 !== 0) cells.push({ date: null, day: 0 });
    return cells;
  }

  pickDate(date: string) {
    this.selectedDate.set(date);
    this.load();
  }

  isSelected(date: string): boolean {
    return date === this.selectedDate();
  }

  isToday(date: string): boolean {
    return date === localDateStr(new Date());
  }

  // ── 教室 → 課程 → 學生 ──

  toggleBranch(name: string) {
    const open = this.openBranch() !== name;
    this.openBranch.set(open ? name : null);
    this.openCourse.set(null);
    this.openStudent.set(null);
    this.punches.set([]);
  }

  toggleCourse(courseId: number) {
    const open = this.openCourse() !== courseId;
    this.openCourse.set(open ? courseId : null);
    this.openStudent.set(null);
    this.punches.set([]);
  }

  toggleStudent(studentId: number) {
    if (this.openStudent() === studentId) {
      this.openStudent.set(null);
      this.punches.set([]);
      return;
    }
    this.openStudent.set(studentId);
    this.manualError.set('');
    this.manualTime.set(new Date().toTimeString().slice(0, 5));
    this.fetchPunches(studentId);
  }

  private fetchPunches(studentId: number) {
    this.punches.set([]);
    this.punchLoading.set(true);
    this.api
      .get<PunchEvent[]>('/attendance/events', {
        punch_date: this.selectedDate(),
        student_id: studentId,
      })
      .subscribe({
        next: (rows) => {
          this.punches.set(rows);
          this.punchLoading.set(false);
        },
        error: (e) => {
          this.error.set(apiErrorMessage(e, '無法載入該學生的打卡紀錄'));
          this.punchLoading.set(false);
        },
      });
  }

  /** 老師手動補打卡：預設現在時間，可改成實際到班時間 */
  submitManual(studentId: number, courseId: number) {
    if (this.manualSaving()) return;
    this.manualError.set('');
    this.manualSaving.set(true);
    this.api
      .post('/attendance/manual', {
        student_id: studentId,
        punch_date: this.selectedDate(),
        punch_time: this.manualTime(),
        course_id: courseId,
      })
      .subscribe({
        next: () => {
          this.manualSaving.set(false);
          this.fetchOverview();
          this.fetchPunches(studentId);
        },
        error: (e) => {
          this.manualError.set(apiErrorMessage(e, '補打卡失敗'));
          this.manualSaving.set(false);
        },
      });
  }

  courseCount(): number {
    return this.overview().reduce((sum, room) => sum + room.courses.length, 0);
  }

  studentCount(): number {
    const ids = new Set<number>();
    for (const room of this.overview()) {
      for (const course of room.courses) {
        for (const s of course.students) ids.add(s.student_id);
      }
    }
    return ids.size;
  }

  timeOf(value: string | null): string {
    return value ? value.slice(11, 16) : '-';
  }

  eventLabel(code: string | null): string {
    if (!code) return '-';
    return EVENT_CODE_LABEL[code] ? `${code} ${EVENT_CODE_LABEL[code]}` : code;
  }
}
