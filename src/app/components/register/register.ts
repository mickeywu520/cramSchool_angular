import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { DialogService } from '../../services/dialog.service';
import { apiErrorMessage } from '../../utils/api-error';

const REMEMBERED_LOGIN_KEY = 'hsedu_remembered_login';

@Component({
  selector: 'app-register',
  imports: [RouterLink, FormsModule],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class Register {
  activeTab = signal<'login' | 'register'>('login');
  showPassword = signal(false);
  showRegPassword = signal(false);
  showRegConfirm = signal(false);
  loginEmail = signal('');
  loginPassword = signal('');
  loading = signal(false);
  rememberAccount = signal(false);

  regUsername = signal('');
  regPassword = signal('');
  regConfirm = signal('');

  private readonly dialog = inject(DialogService);

  constructor(
    private router: Router,
    private auth: AuthService,
    private api: ApiService,
  ) {
    const saved = localStorage.getItem(REMEMBERED_LOGIN_KEY);
    if (saved) {
      this.loginEmail.set(saved);
      this.rememberAccount.set(true);
    }
  }

  setActiveTab(tab: 'login' | 'register') {
    this.activeTab.set(tab);
  }

  togglePassword() {
    this.showPassword.update(v => !v);
  }

  toggleRegPassword() {
    this.showRegPassword.update(v => !v);
  }

  toggleRegConfirm() {
    this.showRegConfirm.update(v => !v);
  }

  async goToRegisterDetails() {
    const username = this.regUsername().trim();
    const password = this.regPassword();
    const confirm = this.regConfirm();

    if (!username) {
      this.dialog.error('請填寫使用者名稱');
      return;
    }
    if (!password || !confirm) {
      this.dialog.error('請填寫密碼');
      return;
    }
    if (password.length < 6) {
      this.dialog.error('密碼至少 6 個字元');
      return;
    }
    if (password !== confirm) {
      this.dialog.error('兩次輸入的密碼不一致');
      return;
    }

    try {
      const res = await lastValueFrom(
        this.api.get<{ available: boolean }>('/auth/check-username', { username })
      );
      if (!res.available) {
        this.dialog.error('此使用者名稱已被使用');
        return;
      }
    } catch (err: any) {
      this.dialog.error(apiErrorMessage(err, '無法檢查使用者名稱，請稍後再試'));
      return;
    }

    this.router.navigate(['/register-details'], {
      state: { username, password },
    });
  }

  handleLogin() {
    const email = this.loginEmail().trim();
    const password = this.loginPassword();

    if (!email || !password) {
      this.dialog.error('請輸入帳號和密碼');
      return;
    }

    const apiEmail = email === 'admin' ? 'admin@cramschool.com' : email;

    this.loading.set(true);
    this.auth.login(apiEmail, password).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (this.rememberAccount()) {
          localStorage.setItem(REMEMBERED_LOGIN_KEY, email);
        } else {
          localStorage.removeItem(REMEMBERED_LOGIN_KEY);
        }
        if (this.auth.canUseAdmin) {
          // 老師直接進聯絡簿；其餘後台帳號進 Banner 管理
          this.router.navigate([res.user.role === 'teacher' ? '/admin/communication' : '/admin/banners']);
        } else {
          this.router.navigate(['/student']);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.dialog.error(apiErrorMessage(err, '登入失敗，請檢查帳號密碼'));
      },
    });
  }
}
