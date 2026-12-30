import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../services/api.service';
import { DialogService } from '../../../services/dialog.service';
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
  remark: string | null;
  punch_count: number;
  first_punch: string | null;
  last_punch: string | null;
}

interface CourseGroup {
  course_id: number | null;
  course_name: string;
  start_time: string | null;
  end_time: string | null;
  students: StudentPunch[];
}

interface BranchGroup {
  branch: string;
  courses: CourseGroup[];
}

interface BranchOption {
  id: number;
  name: string;
}

interface StudentOption {
  id: number;
  student_name: string;
  remark: string | null;
  grade: string | null;
}

interface CalendarCell {
  date: string | null;
  day: number;
}

/** 後端把「有刷卡但當天無課」的學生放在這一組，course_id 為 null */
const OTHER_BRANCH = '其他類別';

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

  normalGroups = computed(() => this.overview().filter(g => g.branch !== OTHER_BRANCH));
  otherStudents = computed(
    () => this.overview().find(g => g.branch === OTHER_BRANCH)?.courses[0]?.students ?? [],
  );

  branches = signal<BranchOption[]>([]);
  otherSearch = signal('');
  otherResults = signal<StudentOption[]>([]);
  otherSearching = signal(false);
  otherPicked = signal<StudentOption | null>(null);
  manualBranchId = signal<number | null>(null);

  openBranch = signal<string | null>(null);
  openCourse = signal<number | null>(null);
  openStudent = signal<number | null>(null);
  punches = signal<PunchEvent[]>([]);
  punchLoading = signal(false);
  manualTime = signal('');
  manualSaving = signal(false);
  manualError = signal('');
  deletingId = signal<number | null>(null);

  constructor(private api: ApiService, private dialog: DialogService) {}

  ngOnInit() {
    this.load();
    this.api.get<BranchOption[]>('/admin/branches').subscribe({
      next: (rows) => {
        this.branches.set(rows);
        if (this.manualBranchId() === null && rows.length > 0) {
          this.manualBranchId.set(rows[0].id);
        }
      },
      error: () => this.branches.set([]),
    });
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
          this.error.set(apiErrorMessage(e, '無法載入簽到記錄'));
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

  toggleCourse(courseId: number | null) {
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
          this.error.set(apiErrorMessage(e, '無法載入該學生的簽到紀錄'));
          this.punchLoading.set(false);
        },
      });
  }

  /** 老師手動補簽到：預設現在時間，可改成實際到班時間 */
  submitManual(studentId: number, courseId: number | null, branchId: number | null = null) {
    if (this.manualSaving()) return;
    this.manualError.set('');
    this.manualSaving.set(true);
    this.api
      .post('/attendance/manual', {
        student_id: studentId,
        punch_date: this.selectedDate(),
        punch_time: this.manualTime(),
        course_id: courseId,
        branch_id: branchId,
      })
      .subscribe({
        next: () => {
          this.manualSaving.set(false);
          if (courseId === null) {
            this.otherPicked.set(null);
            this.otherResults.set([]);
          }
          this.fetchOverview();
          this.fetchPunches(studentId);
        },
        error: (e) => {
          this.manualError.set(apiErrorMessage(e, '補簽到失敗'));
          this.manualSaving.set(false);
        },
      });
  }

  async deletePunch(p: PunchEvent) {
    if (p.event_code !== 'MANUAL' || this.deletingId() !== null) return;
    const confirmed = await this.dialog.confirm(
      `確定要刪除 ${this.timeOf(p.occurred_at)} 的手動補登紀錄嗎？\n刪除後無法復原。`,
      '刪除手動補登',
      '確認刪除'
    );
    if (!confirmed) return;
    this.deletingId.set(p.id);
    this.manualError.set('');
    this.api.delete(`/attendance/events/${p.id}`).subscribe({
      next: () => {
        this.deletingId.set(null);
        const studentId = this.openStudent();
        if (studentId !== null) this.fetchPunches(studentId);
        this.fetchOverview();
      },
      error: (e) => {
        this.deletingId.set(null);
        this.manualError.set(apiErrorMessage(e, '刪除補登紀錄失敗'));
      },
    });
  }

  // ── 其他類別（自習／無課程） ──

  searchStudents() {
    const keyword = this.otherSearch().trim();
    if (!keyword) {
      this.otherResults.set([]);
      return;
    }
    this.otherSearching.set(true);
    this.api.get<StudentOption[]>('/admin/students', { search: keyword }).subscribe({
      next: (rows) => {
        this.otherResults.set(rows.slice(0, 10));
        this.otherSearching.set(false);
      },
      error: (e) => {
        this.manualError.set(apiErrorMessage(e, '搜尋學生失敗'));
        this.otherSearching.set(false);
      },
    });
  }

  pickOtherStudent(student: StudentOption) {
    this.otherPicked.set(student);
    this.otherResults.set([]);
    this.otherSearch.set(student.student_name);
    this.manualError.set('');
    this.manualTime.set(new Date().toTimeString().slice(0, 5));
  }

  courseCount(): number {
    return this.normalGroups().reduce((sum, room) => sum + room.courses.length, 0);
  }

  studentCount(): number {
    const ids = new Set<number>();
    for (const room of this.normalGroups()) {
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
