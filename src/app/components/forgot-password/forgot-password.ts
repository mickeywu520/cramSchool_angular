import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { DialogService } from '../../services/dialog.service';
import { apiErrorMessage } from '../../utils/api-error';
import { lastValueFrom } from 'rxjs';

@Component({
  selector: 'app-forgot-password',
  imports: [RouterLink, FormsModule],
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  identifier = signal('');
  loading = signal(false);

  private readonly dialog = inject(DialogService);

  constructor(private api: ApiService) {}

  async submit() {
    const identifier = this.identifier().trim();
    if (!identifier) {
      this.dialog.error('請輸入信箱或使用者名稱');
      return;
    }

    this.loading.set(true);
    try {
      const res = await lastValueFrom(
        this.api.post<{ message?: string }>('/auth/forgot-password', { email: identifier })
      );
      this.dialog.success(res.message || '若此信箱或帳號存在，我們已發送重設密碼連結');
    } catch (err: any) {
      this.dialog.error(apiErrorMessage(err, '發送失敗，請稍後再試'));
    } finally {
      this.loading.set(false);
    }
  }
}