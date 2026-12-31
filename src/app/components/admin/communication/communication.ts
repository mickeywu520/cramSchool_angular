import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../../services/api.service';
import { DialogService } from '../../../services/dialog.service';
import { apiErrorMessage } from '../../../utils/api-error';
import { lastValueFrom } from 'rxjs';
import { todayTaipei } from '../../../utils/date';

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

interface Branch {
  id: number; name: string;
}

interface Course {
  id: number; name: string; category: string; grade_level: string; subject: string;
  branch_id: number | null; branch_name?: string;
  school_year?: string; semester?: string;
  day_of_week?: number; days_of_week?: string;
  start_date?: string | null; end_date?: string | null;
  is_teaching?: boolean;
}

interface StudentRow {
  student_id: number;
  student_name: string;
  remark?: string | null;
  arrival_time: string;
  departure_time: string;
  progress: string;
  homework: string;
  exam_scope: string;
  exam_today: string;
  announcements: string;
  handout_status: string;
  homework_material: string;
  homework_workbook: string;
  vocab: string;
  exam_score: number | null;
  custom_scores: Record<string, number | null>;
  tutoring_attendance: boolean;
  reschedule_date: string;
  notes: string;
  parent_feedback: string;
  parent_signed: boolean;
  leave_status?: string | null;
  leave_type?: string | null;
  leave_reason?: string | null;
  makeup_date?: string;
  makeup_room?: string;
  makeup_start?: string;
  makeup_end?: string;
}

interface ExamColumn {
  name: string;
  display_order: number;
}

interface SessionData {
  id: number;
  course_id: number;
  entry_date: string;
  tutoring_threshold: number | null;
  class_progress: string;
  class_homework: string;
  class_exam_scope: string;
  class_exam_today: string;
  class_announcements: string;
  exam_columns: ExamColumn[];
  students: StudentRowResponse[];
  enrolled_count?: number;
  punch_generated?: boolean;
  is_published?: boolean;
}

interface StudentRowResponse {
  student_id: number;
  student_name: string;
  remark: string | null;
  arrival_time: string | null;
  departure_time: string | null;
  progress: string | null;
  homework: string | null;
  exam_scope: string | null;
  exam_today: string | null;
  announcements: string | null;
  handout_status: string | null;
  homework_material: string | null;
  homework_workbook: string | null;
  vocab: string | null;
  exam_score: number | null;
  custom_scores: Record<string, number | null>;
  tutoring_attendance: boolean;
  reschedule_date: string | null;
  notes: string | null;
  parent_feedback: string | null;
  parent_signed: boolean;
  leave_status: string | null;
  leave_type: string | null;
  leave_reason: string | null;
  makeup_date: string | null;
  makeup_room: string | null;
  makeup_start: string | null;
  makeup_end: string | null;
}

type ViewMode = 'list' | 'editor';

/** 假別代碼 → 中文（與 leave_applications.leave_type 一致） */
const LEAVE_TYPE_LABEL: Record<string, string> = {
  sick: '病假',
  personal: '事假',
  other: '其他',
};

@Component({
  selector: 'app-admin-communication',
  imports: [FormsModule, CommonModule],
  templateUrl: './communication.html',
  styleUrl: './communication.scss',
})
export class AdminCommunication implements OnInit, OnDestroy {
  viewMode = signal<ViewMode>('list');

  branches = signal<Branch[]>([]);
  selectedBranchId = signal<number | null>(null);
  courses = signal<Course[]>([]);
  filterDate = signal(todayTaipei());
  noRecordWarning = signal('');
  hideStopped = signal(true);

  selectedCourse = signal<Course | null>(null);
  sessionId: number | null = null;
  entryDate = signal(todayTaipei());
  tutoringThreshold = signal<number | null>(null);
  classProgress = signal('');
  classHomework = signal('');
  classExamScope = signal('');
  classExamToday = signal('');
  classAnnouncements = signal('');
  examColumns = signal<ExamColumn[]>([]);
  students = signal<StudentRow[]>([]);
  /** 該課程目前 active 選課人數（後端回傳；無紀錄的日期用學生清單長度） */
  enrolledCount = signal<number | null>(null);
  /** 這筆聯絡簿是否為打卡自動建立（只有這種才顯示「同步選課名單」） */
  punchGenerated = signal(false);
  /** 這筆聯絡簿是否已正式發布（發送過）給家長 */
  isPublished = signal(false);
  /** 聯絡簿名單人數與選課管理人數比對結果；未取得人數時為 null */
  enrollmentCheck = computed(() => {
    const enrolled = this.enrolledCount();
    if (enrolled === null) return null;
    const shown = this.students().length;
    return { matched: shown === enrolled, enrolled, diff: Math.abs(shown - enrolled) };
  });
  /** 過去日期的名單本來就凍結，不再顯示與目前選課人數的比對，避免誤導 */
  showEnrollmentCheck = computed(() => this.entryDate() >= todayTaipei());
  /** 打卡自動建立且名單比目前選課少 → 顯示「同步選課名單」（僅今天／未來，過去日期已凍結不比對） */
  showSyncButton = computed(() => {
    if (!this.showEnrollmentCheck()) return false;
    const enrolled = this.enrolledCount();
    return this.punchGenerated() && enrolled !== null && this.students().length < enrolled;
  });
  newColumnName = signal('');
  templateMode = signal<'default' | 'english' | 'math'>('default');
  /** 成績欄位格式錯誤（小數點後沒有數字），key 為 `student_id:欄位名` */
  scoreErrors = signal<Record<string, boolean>>({});
  handoutOptions = ['完成', '未完成', '遲交', '未帶', '請假', '調課 (交換)'];
  homeworkMaterialOptions = ['完成', '未完成', '遲交', '未帶', '請假'];
  homeworkWorkbookOptions = ['完成', '未完成', '無計算過程', '未帶', '請假'];
  vocabOptions = ['優異', '普通', '待加強', '請假'];
  draftTimer: any = null;
  /** 是否啟用每 5 分鐘自動暫存（預設關閉，由使用者勾選） */
  autoSaveEnabled = signal(false);
  /** 暫存提示文字（手動暫存／自動暫存狀態） */
  draftHint = signal('');

  saving = signal(false);
  loading = signal(false);
  private readonly dialog = inject(DialogService);
  private draftBaseline = '';
  error = signal('');

  /** 目前選擇的上課日期若不在該課程的排課日或課程期間內，回傳提示文字（否則空字串）。 */
  dateWarning = computed(() => {
    const course = this.selectedCourse();
    const dateStr = this.entryDate();
    if (!course || !dateStr) return '';
    const range = `${course.start_date || '—'} ~ ${course.end_date || '—'}`;
    if (course.start_date && dateStr < course.start_date) {
      return `此日期不在課程期間（${range}）。`;
    }
    if (course.end_date && dateStr > course.end_date) {
      return `此日期不在課程期間（${range}）。`;
    }
    let days: number[] = [];
    if (course.days_of_week) {
      days = course.days_of_week.split(',').map(Number).filter(n => n >= 1 && n <= 7);
    } else if (course.day_of_week) {
      days = [course.day_of_week];
    }
    if (days.length === 0) return ''; // 無排課設定時不判斷
    const dow = this.getDayNumber(dateStr);
    if (days.includes(dow)) return '';
    const names = [...days].sort((a, b) => a - b)
      .map(d => '星期' + WEEKDAY_NAMES[d % 7]).join('、');
    return `「${course.name}」的排課日為${names}，${dateStr.replace(/-/g, '/')}（星期${WEEKDAY_NAMES[dow % 7]}）沒有這堂課。`;
  });

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.loadBranches();
    this.loadCourses();
  }

  ngOnDestroy() {
    this.stopDraftTimer();
  }

  async loadBranches() {
    try {
      const res = await lastValueFrom(
        this.api.get<{ id: number; name: string }[]>('/admin/branches')
      );
      this.branches.set(res);
    } catch {}
  }

  async loadCourses() {
    this.loading.set(true);
    try {
      const params: Record<string, any> = {};
      if (this.selectedBranchId()) params['branch_id'] = this.selectedBranchId();
      const res = await lastValueFrom(
        this.api.get<Course[]>('/admin/courses', params)
      );
      this.courses.set(res);
    } catch {
      this.error.set('無法載入課程列表');
    } finally {
      this.loading.set(false);
    }
  }

  filterByBranch(branchId: string) {
    this.selectedBranchId.set(branchId ? Number(branchId) : null);
    this.loadCourses();
  }

  onFilterDateChange() {
    // re-render filtered list
  }

  private getDayNumber(dateStr: string): number {
    const d = new Date(dateStr + 'T00:00:00');
    const jsDay = d.getDay();
    return jsDay === 0 ? 7 : jsDay;
  }

  getFilteredCourses() {
    const dayOfWeek = this.getDayNumber(this.filterDate());
    const filterDate = this.filterDate();
    const filtered = this.courses().filter(c => {
      if (this.hideStopped() && c.is_teaching === false) return false;
      if (c.start_date && filterDate < c.start_date) return false;
      if (c.end_date && filterDate > c.end_date) return false;
      if (c.days_of_week) {
        const days = c.days_of_week.split(',').map(Number);
        return days.includes(dayOfWeek);
      }
      if (c.day_of_week) {
        return c.day_of_week === dayOfWeek;
      }
      return true;
    });
    const order = this.branches().reduce<Record<number, number>>((m, b, i) => {
      m[b.id] = i;
      return m;
    }, {});
    const gradeOrder: Record<string, number> = {
      '小四': 1, '小五': 2, '小六': 3,
      '國七': 4, '國八': 5, '國九': 6,
      '高一': 7, '高二': 8, '高三': 9,
    };
    return filtered.sort((a, b) => {
      const aStop = a.is_teaching === false ? 1 : 0;
      const bStop = b.is_teaching === false ? 1 : 0;
      if (aStop !== bStop) return aStop - bStop;
      const aBranch = a.branch_id != null ? (order[a.branch_id] ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      const bBranch = b.branch_id != null ? (order[b.branch_id] ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      if (aBranch !== bBranch) return aBranch - bBranch;
      const aSy = Number(a.school_year) || 0;
      const bSy = Number(b.school_year) || 0;
      if (aSy !== bSy) return aSy - bSy;
      const aSem = (a.semester || '').includes('下') ? 1 : 0;
      const bSem = (b.semester || '').includes('下') ? 1 : 0;
      if (aSem !== bSem) return aSem - bSem;
      const ag = gradeOrder[a.grade_level] ?? Number.MAX_SAFE_INTEGER;
      const bg = gradeOrder[b.grade_level] ?? Number.MAX_SAFE_INTEGER;
      return ag - bg;
    });
  }

  async selectCourse(course: Course) {
    this.selectedCourse.set(course);
    this.sessionId = null;
    this.entryDate.set(this.filterDate());
    this.resetClassFields();
    this.examColumns.set([]);
    this.students.set([]);
    this.enrolledCount.set(null);
    this.punchGenerated.set(false);
    this.isPublished.set(false);
    this.error.set('');
    this.autoSaveEnabled.set(false);
    this.draftHint.set('');
    this.stopDraftTimer();

    await this.tryLoadExistingSession();
    this.viewMode.set('editor');
  }

  private resetClassFields() {
    this.tutoringThreshold.set(null);
    this.classProgress.set('');
    this.classHomework.set('');
    this.classExamScope.set('');
    this.classExamToday.set('');
    this.classAnnouncements.set('');
  }

  async tryLoadExistingSession() {
    const course = this.selectedCourse();
    if (!course) return;
    this.loading.set(true);
    try {
      const sessions = await lastValueFrom(
        this.api.get<any[]>('/admin/communication-sessions', {
          course_id: course.id,
        })
      ) as any[];
      const today = this.entryDate();
      const match = sessions.find((s: any) => s.entry_date === today);
      if (match) {
        this.noRecordWarning.set('');
        await this.loadSession(match.id);
      } else {
        // 切到沒有聯絡簿的日期時必須放掉上一個 sessionId，
        // 否則自動暫存會把上一筆聯絡簿改成這個日期、蓋掉它的名單（12/08 回報）
        this.sessionId = null;
        this.resetClassFields();
        this.examColumns.set([]);
        // 過去日期沒有紀錄時，畫面只能是「目前」選課名單，先講清楚避免誤會
        this.noRecordWarning.set(
          today < todayTaipei()
            ? '此日期尚無聯絡簿紀錄，下方名單為目前選課學生；儲存後即固定。'
            : ''
        );
        await this.loadStudentsList();
      }
    } catch {
      this.sessionId = null;
      await this.loadStudentsList();
    } finally {
      this.loading.set(false);
    }
  }

  async loadSession(id: number) {
    try {
      const data = await lastValueFrom(
        this.api.get<SessionData>(`/admin/communication-sessions/${id}`)
      );
      this.sessionId = data.id;
      this.tutoringThreshold.set(data.tutoring_threshold);
      this.classProgress.set(data.class_progress || '');
      this.classHomework.set(data.class_homework || '');
      this.classExamScope.set(data.class_exam_scope || '');
      this.classExamToday.set(data.class_exam_today || '');
      this.classAnnouncements.set(data.class_announcements || '');
      this.examColumns.set(data.exam_columns || []);
      this.entryDate.set(data.entry_date);
      const rows: StudentRow[] = data.students.map(s => ({
        student_id: s.student_id,
        student_name: s.student_name,
        remark: s.remark,
        arrival_time: s.arrival_time || '',
        departure_time: s.departure_time || '',
        progress: s.progress || '',
        homework: s.homework || '',
        exam_scope: s.exam_scope || '',
        exam_today: s.exam_today || '',
        announcements: s.announcements || '',
        // 舊紀錄作業欄位為空時套用與新名單相同的預設「完成」（12/17 客戶回報）
        handout_status: s.handout_status || '完成',
        homework_material: s.homework_material || (this.templateMode() === 'math' ? '完成' : ''),
        homework_workbook: s.homework_workbook || (this.templateMode() === 'math' ? '完成' : ''),
        vocab: s.vocab || '優異',
        exam_score: s.exam_score,
        custom_scores: s.custom_scores || {},
        tutoring_attendance: s.tutoring_attendance,
        reschedule_date: s.reschedule_date || '',
        notes: s.notes || '',
        parent_feedback: s.parent_feedback || '',
        parent_signed: s.parent_signed,
        leave_status: s.leave_status || null,
        leave_type: s.leave_type || null,
        leave_reason: s.leave_reason || null,
        makeup_date: s.makeup_date || '',
        makeup_room: s.makeup_room || '',
        makeup_start: s.makeup_start || '',
        makeup_end: s.makeup_end || '',
      }));
      // 過去日期 → 名單固定（不再併入後來選課的學生）；已簽核不再凍結（12/19 客戶確認）
      // 今天／未來 → 補上目前 active 選課但還沒在名單裡的學生
      this.enrolledCount.set(data.enrolled_count ?? null);
      this.punchGenerated.set(!!data.punch_generated);
      this.isPublished.set(!!data.is_published);
      const frozen = data.entry_date < todayTaipei();
      if (!frozen) {
        await this.appendMissingEnrolled(rows);
      }
      this.applyClassToStudents(rows);
      this.students.set(rows);
      this.scoreErrors.set({});
      this.draftBaseline = this.snapshot();
    } catch {
      this.enrolledCount.set(null);
      this.punchGenerated.set(false);
      this.error.set('無法載入聯絡簿記錄');
    }
  }

  /** 已核准請假 → 鎖住輸入；待審核只提示（可能被駁回，學生仍會來上課） */
  isOnLeave(s: StudentRow): boolean {
    return s.leave_status === 'approved';
  }

  /** 姓名下方的請假徽章（已駁回不顯示） */
  leaveBadge(s: StudentRow): string {
    if (!s.leave_status || s.leave_status === 'rejected') return '';
    const type = LEAVE_TYPE_LABEL[s.leave_type || ''] || '請假';
    return s.leave_status === 'approved' ? `請假 · ${type}` : `${type}（待審核）`;
  }

  /** 已核准的補課資訊：補 11/07 補A 14:00-16:00 */
  makeupLabel(s: StudentRow): string {
    if (!s.makeup_date) return '';
    const day = s.makeup_date.slice(5).replace('-', '/');
    const room = s.makeup_room ? ` ${s.makeup_room}` : '';
    const time = s.makeup_start
      ? ` ${s.makeup_start}${s.makeup_end ? '-' + s.makeup_end : ''}`
      : '';
    return `補 ${day}${room}${time}`;
  }

  private blankStudentRow(s: { id: number; student_name: string; remark?: string | null }): StudentRow {
    return {
      student_id: s.id,
      student_name: s.student_name,
      remark: s.remark ?? null,
      arrival_time: '',
      departure_time: '',
      progress: '',
      homework: '',
      exam_scope: '',
      exam_today: '',
      announcements: '',
      handout_status: '完成',
      homework_material: this.templateMode() === 'math' ? '完成' : '',
      homework_workbook: this.templateMode() === 'math' ? '完成' : '',
      vocab: '優異',
      exam_score: null,
      custom_scores: {},
      tutoring_attendance: false,
      reschedule_date: '',
      notes: '',
      parent_feedback: '',
      parent_signed: false,
      leave_status: null,
      leave_type: null,
      leave_reason: null,
      makeup_date: '',
      makeup_room: '',
      makeup_start: '',
      makeup_end: '',
    };
  }

  private async appendMissingEnrolled(rows: StudentRow[]) {
    const course = this.selectedCourse();
    if (!course) return;
    try {
      const list = await lastValueFrom(
        this.api.get<any[]>('/admin/students', { course_id: course.id })
      );
      const existing = new Set(rows.map(r => r.student_id));
      for (const s of list) {
        if (!existing.has(s.id)) rows.push(this.blankStudentRow(s));
      }
      // 與選課管理同一排序：依加入選課時間（舊到新）
      const order = new Map<number, number>(list.map((s, i) => [s.id, i]));
      rows.sort((a, b) =>
        (order.get(a.student_id) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.student_id) ?? Number.MAX_SAFE_INTEGER)
      );
    } catch {
      // 併入選課名單失敗時，不影響既有 session 內容
    }
  }

  async loadStudentsList() {
    const course = this.selectedCourse();
    if (!course) return;
    try {
      const list = await lastValueFrom(
        this.api.get<any[]>('/admin/students', { course_id: course.id })
      );
      this.enrolledCount.set(list.length);
      this.punchGenerated.set(false);
      this.isPublished.set(false);
      this.students.set(list.map(s => this.blankStudentRow(s)));
      this.scoreErrors.set({});
      this.draftBaseline = this.snapshot();
    } catch {
      this.error.set('無法載入學生列表');
      this.enrolledCount.set(null);
      this.punchGenerated.set(false);
      this.isPublished.set(false);
      this.students.set([]);
      this.draftBaseline = this.snapshot();
    }
  }

  onChangeDate() {
    if (this.selectedCourse()) {
      this.tryLoadExistingSession();
    }
  }

  goBack() {
    this.stopDraftTimer();
    this.autoSaveEnabled.set(false);
    this.draftHint.set('');
    this.viewMode.set('list');
    this.selectedCourse.set(null);
    this.sessionId = null;
    this.error.set('');
  }

  recalcTutoring() {
    const threshold = this.tutoringThreshold();
    this.students.update(list =>
      list.map(s => {
        const score = this.firstExamScore(s);
        return {
          ...s,
          tutoring_attendance: score != null && threshold != null
            ? score < threshold
            : false,
        };
      })
    );
  }

  /** 輔導標準以第一個考試欄位為主（12/09 客戶需求） */
  private firstExamScore(s: StudentRow): number | null {
    const col = this.examColumns()[0]?.name;
    return col ? (s.custom_scores[col] ?? null) : null;
  }

  onExamScoreChange() {
    this.recalcTutoring();
  }

  /** 成績輸入防呆：只留數字與一個小數點，小數最多一位；結尾只有小數點則標紅 */
  onScoreInput(s: StudentRow, colName: string, event: Event) {
    const el = event.target as HTMLInputElement;
    const raw = el.value;
    let cleaned = raw.replace(/[^\d.]/g, '');
    const dot = cleaned.indexOf('.');
    if (dot !== -1) {
      cleaned = cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '').slice(0, 1);
    }
    if (cleaned !== raw) el.value = cleaned;
    const key = `${s.student_id}:${colName}`;
    const invalid = cleaned.endsWith('.');
    const num = Number(cleaned);
    // 「90.」先存 90，避免 Angular 把輸入框重繪成空白；發送時再由 red 標記擋下
    s.custom_scores[colName] = cleaned === '' || !Number.isFinite(num) ? null : num;
    const errors = this.scoreErrors();
    if (!!errors[key] !== invalid) {
      const next = { ...errors };
      if (invalid) next[key] = true; else delete next[key];
      this.scoreErrors.set(next);
    }
    this.recalcTutoring();
  }

  isScoreInvalid(s: StudentRow, colName: string): boolean {
    return !!this.scoreErrors()[`${s.student_id}:${colName}`];
  }

  onExamScoreKeydown(event: KeyboardEvent) {
    // type=number 仍可輸入 e/E/+/-，一律擋掉，只留數字
    if (['e', 'E', '+', '-'].includes(event.key)) {
      event.preventDefault();
      return;
    }
    if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
    } else {
      return;
    }

    const current = event.target as HTMLInputElement;
    const studentList = this.students();
    const columns = this.examColumns();
    const numStudents = studentList.length;
    const numCols = columns.length; // 只剩自訂欄位，固定考試分數已移除
    if (numStudents === 0 || numCols === 0) return;

    const allInputs = document.querySelectorAll<HTMLInputElement>('.exam-score-input');
    const currentIdx = Array.from(allInputs).indexOf(current);
    if (currentIdx === -1) return;

    // DOM order: group by student, each student has custom cols
    // So currentIdx = row * numCols + col
    const col = currentIdx % numCols;
    const row = Math.floor(currentIdx / numCols);

    let nextRow: number;
    let nextCol: number;

    if (event.key === 'ArrowUp') {
      nextRow = row - 1;
      nextCol = col;
      if (nextRow < 0) {
        nextRow = numStudents - 1;
        nextCol = (col - 1 + numCols) % numCols;
      }
    } else {
      // Enter or ArrowDown
      nextRow = row + 1;
      nextCol = col;
      if (nextRow >= numStudents) {
        nextRow = 0;
        nextCol = (col + 1) % numCols;
      }
    }

    const nextInputIdx = nextRow * numCols + nextCol;
    const nextInput = allInputs[nextInputIdx];
    nextInput?.focus();
    nextInput?.select();
  }

  onThresholdChange() {
    this.recalcTutoring();
  }

  /** 班級共用欄位是全班預設值：載入時有值就覆蓋學生欄位，讓舊資料也對齊 */
  private applyClassToStudents(rows: StudentRow[]) {
    const values: Record<string, string> = {
      progress: this.classProgress(),
      homework: this.classHomework(),
      exam_scope: this.classExamScope(),
      exam_today: this.classExamToday(),
      announcements: this.classAnnouncements(),
    };
    for (const s of rows) {
      for (const [field, value] of Object.entries(values)) {
        if (value) (s as any)[field] = value;
      }
    }
  }

  /** 修改班級共用欄位時，立即覆蓋全班學生的對應欄位 */
  syncToStudents(field: string, value: string) {
    this.students.update(list =>
      list.map(s => ({ ...s, [field]: value }))
    );
  }

  setTemplate(mode: 'default' | 'english' | 'math') {
    this.templateMode.set(mode);
    if (mode !== 'math') return;
    // 國中數學模板：講義作業、題本作業預設已完成（12/14 客戶需求）
    this.students.update(list =>
      list.map(s => ({
        ...s,
        homework_material: s.homework_material || '完成',
        homework_workbook: s.homework_workbook || '完成',
      }))
    );
  }

  addExamColumn() {
    const name = this.newColumnName().trim();
    if (!name) {
      this.dialog.error('請先輸入考試欄位名稱');
      return;
    }
    const existing = this.examColumns();
    if (existing.some(c => c.name === name)) {
      this.error.set('欄位名稱已存在');
      return;
    }
    this.examColumns.update(list => [
      ...list,
      { name, display_order: list.length },
    ]);
    this.newColumnName.set('');
    this.error.set('');
  }

  removeExamColumn(index: number) {
    const col = this.examColumns()[index];
    if (!col) return;
    this.examColumns.update(list => list.filter((_, i) => i !== index));
    this.students.update(list =>
      list.map(s => {
        const cs = { ...s.custom_scores };
        delete cs[col.name];
        return { ...s, custom_scores: cs };
      })
    );
  }

  async save() {
    const course = this.selectedCourse();
    if (!course) return;
    if (Object.keys(this.scoreErrors()).length > 0) {
      this.dialog.error('成績格式錯誤：小數點後需輸入 1 位數字（例如 90.5），請修正紅框欄位後再發送。');
      return;
    }
    if (this.dateWarning()) {
      this.error.set(this.dateWarning());
      return;
    }
    const alreadySent = this.sessionId != null && this.isPublished();
    const confirmMessage = alreadySent
      ? '聯絡簿已經發送過，是否更新內容？\n確認後家長將看到目前填寫的內容。'
      : '確定要發送聯絡簿嗎？\n發送後家長將看到目前填寫的內容。';
    const confirmed = await this.dialog.confirm(
      confirmMessage,
      '發送聯絡簿',
      alreadySent ? '確認更新' : '確認發送'
    );
    if (!confirmed) return;
    this.error.set('');
    this.saving.set(true);

    try {
      const payload = { ...this.buildPayload(), publish: true };

      if (this.sessionId) {
        await lastValueFrom(
          this.api.put(`/admin/communication-sessions/${this.sessionId}`, payload)
        );
      } else {
        const created = await lastValueFrom(
          this.api.post<any>('/admin/communication-sessions', payload)
        );
        this.sessionId = created.id;
      }
      this.noRecordWarning.set('');
      this.isPublished.set(true);
      this.draftBaseline = this.snapshot();
      this.dialog.success('聯絡簿記錄已儲存！');
    } catch (err: any) {
      this.error.set(apiErrorMessage(err, '儲存失敗，請稍後再試'));
    } finally {
      this.saving.set(false);
    }
  }

  async syncEnrolled() {
    if (!this.sessionId || this.saving()) return;
    this.saving.set(true);
    try {
      await lastValueFrom(
        this.api.post(`/admin/communication-sessions/${this.sessionId}/sync-enrolled`, {})
      );
      await this.loadSession(this.sessionId);
      this.dialog.success('已同步選課名單');
    } catch (err: any) {
      this.error.set(apiErrorMessage(err, '同步選課名單失敗'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteSession() {
    if (!this.sessionId) return;
    if (!confirm('確定刪除此聯絡簿記錄？所有學生的資料將一併刪除。')) return;
    try {
      await lastValueFrom(
        this.api.delete(`/admin/communication-sessions/${this.sessionId}`)
      );
      this.dialog.success('已刪除');
      this.goBack();
    } catch {
      this.error.set('刪除失敗');
    }
  }

  toggleAutoSave() {
    this.autoSaveEnabled.update(v => !v);
    if (this.autoSaveEnabled()) {
      this.startDraftTimer();
      this.draftHint.set('自動暫存每 5 分鐘');
    } else {
      this.stopDraftTimer();
      this.draftHint.set('');
    }
  }

  startDraftTimer() {
    this.stopDraftTimer();
    this.draftTimer = setInterval(() => {
      if (this.selectedCourse()) {
        this.saveDraft();
      }
    }, 300000);
  }

  stopDraftTimer() {
    if (this.draftTimer) {
      clearInterval(this.draftTimer);
      this.draftTimer = null;
    }
  }

  async manualSaveDraft() {
    if (!this.selectedCourse() || this.saving()) return;
    if (this.dateWarning()) {
      this.error.set(this.dateWarning());
      return;
    }
    this.error.set('');
    if (await this.saveDraft()) {
      this.draftHint.set('已暫存聯絡簿');
    }
  }

  async saveDraft(): Promise<boolean> {
    if (!this.selectedCourse() || this.saving()) return false;
    if (this.dateWarning()) return false; // 非排課日不暫存，避免建立無效紀錄
    // 沒有任何改動就不寫：單純切換日期查看時，不該建立/覆寫聯絡簿
    if (this.snapshot() === this.draftBaseline) return true;
    const payload = { ...this.buildPayload(), publish: false };
    this.saving.set(true);
    try {
      if (this.sessionId) {
        await lastValueFrom(this.api.put(`/admin/communication-sessions/${this.sessionId}`, payload));
      } else {
        const created = await lastValueFrom(this.api.post<any>('/admin/communication-sessions', payload));
        this.sessionId = created.id;
        this.isPublished.set(!!created.is_published);
        this.noRecordWarning.set('');
      }
      this.draftBaseline = this.snapshot();
      return true;
    } catch (err: any) {
      if (this.autoSaveEnabled()) return false; // 自動暫存失敗維持 silent
      this.error.set(apiErrorMessage(err, '暫存失敗，請稍後再試'));
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  private snapshot(): string {
    return JSON.stringify(this.buildPayload());
  }

  private buildPayload() {
    const course = this.selectedCourse()!;
    return {
      course_id: course.id,
      entry_date: this.entryDate(),
      tutoring_threshold: this.tutoringThreshold(),
      class_progress: this.classProgress() || null,
      class_homework: this.classHomework() || null,
      class_exam_scope: this.classExamScope() || null,
      class_exam_today: this.classExamToday() || null,
      class_announcements: this.classAnnouncements() || null,
      exam_columns: this.examColumns().map((c, i) => ({ name: c.name, display_order: i })),
      students: this.students().map(s => ({
        student_id: s.student_id,
        arrival_time: s.arrival_time || null,
        departure_time: s.departure_time || null,
        progress: s.progress || null,
        homework: s.homework || null,
        exam_scope: s.exam_scope || null,
        exam_today: s.exam_today || null,
        announcements: s.announcements || null,
        handout_status: s.handout_status || null,
        homework_material: s.homework_material || null,
        homework_workbook: s.homework_workbook || null,
        vocab: s.vocab || null,
        exam_score: this.firstExamScore(s),
        custom_scores: s.custom_scores,
        tutoring_attendance: s.tutoring_attendance,
        reschedule_date: s.reschedule_date || null,
        notes: s.notes || null,
      })),
    };
  }

  trackByStudent(index: number, s: StudentRow): number {
    return s.student_id;
  }

  /** 計算自訂考試列平均 */
  avgCustomScore(colName: string): number | null {
    const scores = this.students().map(s => s.custom_scores[colName]).filter(v => v != null && v !== undefined) as number[];
    return scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : null;
  }
}
