import { Component, signal, OnInit, OnDestroy, inject } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { apiErrorMessage } from '../../utils/api-error';
import { AuthService } from '../../services/auth.service';
import { StudentContextService } from '../../services/student-context.service';
import { StudentSwitcher } from '../student-switcher/student-switcher';
import { lastValueFrom } from 'rxjs';
import { GRADE_OPTIONS } from '../../constants/grades';
import { DialogService } from '../../services/dialog.service';
import { isBetaTester } from '../../utils/beta-tester';

interface StudentData {
  id: number;
  student_name: string;
  gender: string;
  birth_date: string;
  school: string;
  grade: string;
  class_name?: string;
  parent_name: string;
  parent_title?: string;
  phone: string;
  parent2_name?: string;
  parent2_title?: string;
  parent2_phone?: string;
  home_phone?: string;
  id_number?: string;
  interested_subjects?: string[];
  avatar_url?: string;
  student_number?: string;
  email: string;
  parent_username?: string;
  parent_email?: string;
}

const AVATAR_COLORS = [
  '#F44336', '#E91E63', '#9C27B0', '#673AB7', '#3F51B5',
  '#2196F3', '#0097A7', '#009688', '#4CAF50', '#8BC34A',
  '#FF9800', '#FF5722', '#795548', '#607D8B',
];

@Component({
  selector: 'app-edit-profile',
  imports: [RouterLink, CommonModule, FormsModule, StudentSwitcher],
  templateUrl: './edit-profile.html',
  styleUrl: './edit-profile.scss',
})
export class EditProfile implements OnInit, OnDestroy {
  loading = signal(true);
  saving = signal(false);
  error = signal('');

  private readonly dialog = inject(DialogService);

  student = signal<StudentData | null>(null);
  private unsub: (() => void) | null = null;

  studentName = signal('');
  gender = signal('');
  birthDate = signal('');
  school = signal('');
  grade = signal('');
  className = signal('');
  parentName = signal('');
  parentTitle = signal('');
  phone = signal('');
  parent2Name = signal('');
  parent2Title = signal('');
  parent2Phone = signal('');
  homePhone = signal('');
  idNumber = signal('');
  originalAccount = signal('');
  loginPassword = signal('');
  showLoginPassword = signal(false);
  parentUsername = signal('');
  parentEmail = signal('');
  subjects = signal<Record<string, boolean>>({
    '數學科': false,
    '英文科': false,
    '理化科': false,
    '國文科': false,
  });

  gradeOptions = signal<string[]>(GRADE_OPTIONS);

  /** 學生以學生登入帳號登入時，個人資料不可修改 */
  get isStudentAccount(): boolean {
    return this.auth.isStudentAccount;
  }

  // ── 新增小孩（家長限定，最多 3 位）──
  readonly childGradeOptions = GRADE_OPTIONS;
  showAddChild = signal(false);
  showChildPassword = signal(false);
  childSaving = signal(false);
  childForm = {
    student_name: '',
    gender: '男',
    birth_date: '',
    id_number: '',
    login_password: '',
    school: '',
    grade: '',
    class_name: '',
  };

  get canAddChild(): boolean {
    return !this.isStudentAccount && this.ctx.students().length < 3;
  }

  async submitChild() {
    if (!this.childForm.student_name || !this.childForm.birth_date || !this.childForm.school || !this.childForm.grade) {
      this.dialog.error('姓名、生日、學校、年級為必填');
      return;
    }
    const account = this.childForm.id_number.trim();
    if (!account) {
      this.dialog.error('學生登入帳號不得為空');
      return;
    }
    if (!this.childForm.login_password) {
      this.dialog.error('學生登入密碼不得為空');
      return;
    }
    if (this.childForm.login_password.length < 6) {
      this.dialog.error('學生登入密碼至少 6 個字元');
      return;
    }
    if (this.childForm.login_password === account) {
      this.dialog.error('學生登入密碼不可與帳號相同');
      return;
    }
    this.childSaving.set(true);
    try {
      const created = await lastValueFrom(
        this.api.post<StudentData>('/student/children', {
          ...this.childForm,
          id_number: account,
          login_password: this.childForm.login_password,
          class_name: this.childForm.class_name || null,
        })
      );
      await this.ctx.reloadStudents();
      this.showAddChild.set(false);
      this.childForm = { student_name: '', gender: '男', birth_date: '', id_number: '', login_password: '', school: '', grade: '', class_name: '' };
      this.ctx.select(created.id);
    } catch (e) {
      this.dialog.error(apiErrorMessage(e, '新增小孩失敗'));
    } finally {
      this.childSaving.set(false);
    }
  }

  constructor(
    private api: ApiService,
    private auth: AuthService,
    public ctx: StudentContextService,
    private router: Router,
  ) {}

  ngOnInit() {
    this.init();
  }

  async init() {
    await this.ctx.loadStudents();
    if (this.ctx.noStudents) {
      this.loading.set(false);
      return;
    }
    this.unsub = this.ctx.onStudentChange(() => this.loadProfile());
    await this.loadProfile();
  }

  ngOnDestroy() {
    this.unsub?.();
  }

  async loadProfile() {
    this.loading.set(true);
    try {
      const data = await lastValueFrom(
        this.api.get<StudentData>('/student/me', this.ctx.param)
      );
      this.student.set(data);
      this.studentName.set(data.student_name);
      this.gender.set(data.gender);
      this.birthDate.set(data.birth_date);
      this.school.set(data.school);
      this.grade.set(data.grade);
      // 舊資料可能是「國小五年級」「國二」等舊制年級，沒有對應選項會顯示空白
      this.gradeOptions.set(
        data.grade && !GRADE_OPTIONS.includes(data.grade)
          ? [data.grade, ...GRADE_OPTIONS]
          : GRADE_OPTIONS
      );
      this.className.set(data.class_name || '');
      this.parentName.set(data.parent_name);
      this.parentTitle.set(data.parent_title || '');
      this.phone.set(data.phone);
      this.parent2Name.set(data.parent2_name || '');
      this.parent2Title.set(data.parent2_title || '');
      this.parent2Phone.set(data.parent2_phone || '');
      this.homePhone.set(data.home_phone || '');
      this.idNumber.set(data.id_number || '');
      this.originalAccount.set(data.id_number || '');
      this.loginPassword.set('');
      this.parentUsername.set(data.parent_username || '');
      this.parentEmail.set(data.parent_email || '');
      const subs: Record<string, boolean> = {};
      const subjects = data.interested_subjects || [];
      for (const key of ['數學科', '英文科', '理化科', '國文科']) {
        subs[key] = subjects.includes(key);
      }
      this.subjects.set(subs);
    } catch {
      this.error.set('載入資料失敗');
    } finally {
      this.loading.set(false);
    }
  }

  async save() {
    this.error.set('');

    if (!this.studentName() || !this.gender() || !this.school() || !this.grade() || !this.parentName() || !this.phone()) {
      this.error.set('請填寫所有必填欄位');
      return;
    }
    if (this.loginPassword() && this.loginPassword().length < 6) {
      this.dialog.error('學生登入密碼至少 6 個字元');
      return;
    }
    const account = this.idNumber().trim();
    if (!account) {
      this.dialog.error('學生登入帳號不得為空');
      return;
    }
    if (account !== this.originalAccount() && !this.loginPassword()) {
      this.dialog.error('學生登入密碼不得為空');
      return;
    }
    if (this.loginPassword() && this.loginPassword() === account) {
      this.dialog.error('學生登入密碼不可與帳號相同');
      return;
    }

    this.saving.set(true);
    try {
      const selectedSubjects = Object.entries(this.subjects())
        .filter(([, v]) => v)
        .map(([k]) => k);

      await lastValueFrom(
        this.api.put('/student/me', {
          student_name: this.studentName(),
          gender: this.gender(),
          birth_date: this.birthDate() || null,
          school: this.school(),
          grade: this.grade(),
          class_name: this.className() || null,
          parent_name: this.parentName(),
          parent_title: this.parentTitle() || null,
          phone: this.phone(),
          parent2_name: this.parent2Name() || null,
          parent2_title: this.parent2Title() || null,
          parent2_phone: this.parent2Phone() || null,
          home_phone: this.homePhone() || null,
          id_number: this.idNumber() || null,
          login_password: this.loginPassword() || null,
          parent_username: this.parentUsername().trim() || null,
          parent_email: this.parentEmail().trim() || null,
          interested_subjects: selectedSubjects,
        }, this.ctx.param)
      );
      this.dialog.success('資料更新成功');
    } catch (err: any) {
      this.dialog.error(apiErrorMessage(err, '更新失敗，請稍後再試'));
    } finally {
      this.saving.set(false);
    }
  }

  getInitial(name: string): string {
    return name?.charAt(0) || '?';
  }

  getAvatarColor(name: string): string {
    let hash = 0;
    for (let i = 0; i < (name || '').length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  toggleSubject(subject: string) {
    this.subjects.update(d => ({ ...d, [subject]: !d[subject] }));
  }

  toggleLoginPassword() {
    this.showLoginPassword.update(v => !v);
  }

  toggleChildPassword() {
    this.showChildPassword.update(v => !v);
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/']);
  }

  isBetaTester(): boolean {
    return isBetaTester(this.auth.currentUser());
  }
}
