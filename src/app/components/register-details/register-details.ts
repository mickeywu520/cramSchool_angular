import { Component, inject, signal, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../services/api.service';
import { DialogService } from '../../services/dialog.service';
import { apiErrorMessage } from '../../utils/api-error';
import { AuthService } from '../../services/auth.service';
import { lastValueFrom } from 'rxjs';
import { GRADE_OPTIONS } from '../../constants/grades';

interface StudentForm {
  studentName: string;
  gender: string;
  birthDate: string;
  school: string;
  grade: string;
  className: string;
  idNumber: string;
  loginPassword: string;
}

@Component({
  selector: 'app-register-details',
  imports: [RouterLink, FormsModule, CommonModule],
  templateUrl: './register-details.html',
  styleUrl: './register-details.scss',
})
export class RegisterDetails implements OnInit {
  loading = signal(false);
  passwordVisible = signal<Record<number, boolean>>({});

  private readonly dialog = inject(DialogService);

  email = '';
  password = '';
  username = '';

  students = signal<StudentForm[]>([
    this.emptyStudent(),
  ]);

  parentName = signal('');
  parentTitle = signal('');
  phone = signal('');
  parent2Name = signal('');
  parent2Title = signal('');
  parent2Phone = signal('');
  homePhone = signal('');

  parentTitleOptions = ['爸爸', '媽媽', '爺爺', '奶奶', '其他'];

  gradeOptions = GRADE_OPTIONS;

  constructor(
    private router: Router,
    private api: ApiService,
    private auth: AuthService,
  ) {}

  private emptyStudent(): StudentForm {
    return {
      studentName: '',
      gender: '',
      birthDate: '',
      school: '',
      grade: '',
      className: '',
      idNumber: '',
      loginPassword: '',
    };
  }

  ngOnInit() {
    const state = history.state as { password?: string; username?: string };
    if (!state?.password) {
      this.router.navigate(['/register']);
      return;
    }
    this.password = state.password;
    this.username = state.username ?? '';
  }

  get canAddStudent(): boolean {
    return this.students().length < 3;
  }

  addStudent() {
    if (!this.canAddStudent) return;
    this.students.update(list => [...list, this.emptyStudent()]);
  }

  removeStudent(index: number) {
    this.students.update(list => list.filter((_, i) => i !== index));
  }

  updateStudentField(index: number, field: keyof StudentForm, value: string) {
    this.students.update(list =>
      list.map((s, i) => (i === index ? { ...s, [field]: value } : s))
    );
  }

  togglePasswordVisible(index: number) {
    this.passwordVisible.update(v => ({ ...v, [index]: !v[index] }));
  }

  async submit() {
    const email = this.email.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.dialog.error('請填寫有效的電子郵件');
      return;
    }
    if (!this.parentName() || !this.phone()) {
      this.dialog.error('請填寫家長姓名與聯絡電話');
      return;
    }

    const list = this.students();
    for (const s of list) {
      if (!s.studentName || !s.gender || !s.birthDate || !s.school || !s.grade) {
        this.dialog.error('請填寫所有學生的必填欄位');
        return;
      }
    }
    for (let i = 0; i < list.length; i++) {
      const account = list[i].idNumber.trim();
      const password = list[i].loginPassword;
      if (account && !password) {
        this.dialog.error(`第 ${i + 1} 位學生的登入密碼不得為空`);
        return;
      }
      if (!account && password) {
        this.dialog.error(`第 ${i + 1} 位學生的登入帳號不得為空`);
        return;
      }
      if (password && password.length < 6) {
        this.dialog.error(`第 ${i + 1} 位學生的登入密碼至少 6 個字元`);
        return;
      }
      if (password && password === account) {
        this.dialog.error(`第 ${i + 1} 位學生的登入密碼不可與帳號相同`);
        return;
      }
    }

    this.loading.set(true);

    try {
      const students = list.map(s => ({
        student_name: s.studentName,
        gender: s.gender,
        birth_date: s.birthDate,
        school: s.school,
        grade: s.grade,
        class_name: s.className || null,
        id_number: s.idNumber.trim() || null,
        login_password: s.loginPassword || null,
      }));

      await lastValueFrom(
        this.api.post('/auth/register', {
          email,
          username: this.username || null,
          password: this.password,
          parent_name: this.parentName(),
          parent_title: this.parentTitle() || null,
          phone: this.phone(),
          parent2_name: this.parent2Name() || null,
          parent2_title: this.parent2Title() || null,
          parent2_phone: this.parent2Phone() || null,
          home_phone: this.homePhone() || null,
          students,
        })
      );

      // Auto-login after successful registration
      await lastValueFrom(
        this.auth.login(email, this.password)
      );
      this.router.navigate(['/student']);
    } catch (err: any) {
      this.dialog.error(apiErrorMessage(err, '註冊失敗，請稍後再試'));
    } finally {
      this.loading.set(false);
    }
  }
}
