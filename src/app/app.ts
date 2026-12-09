import { Component, OnDestroy, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SessionService } from './services/session.service';
import { AuthService } from './services/auth.service';
import { AppDialog } from './components/dialog/dialog';
import { isTokenExpired } from './utils/jwt';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AppDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnDestroy {
  protected readonly title = signal('cram-school');
  /** 後台續命提示：warn = 剩 3 分鐘、final = 剩 1 分鐘 */
  renewPrompt = signal<'warn' | 'final' | null>(null);
  private warnDismissed = false;
  private finalDismissed = false;
  private promptedToken: string | null = null;
  private timer = setInterval(() => this.checkToken(), 10000);

  constructor(protected session: SessionService, private auth: AuthService) {
    window.addEventListener('storage', this.onStorage);
  }

  ngOnDestroy() {
    clearInterval(this.timer);
    window.removeEventListener('storage', this.onStorage);
  }

  /** 其他分頁續命成功：本頁直接關掉彈窗，沿用新 token */
  private onStorage = (event: StorageEvent) => {
    if (event.key !== 'access_token' || !event.newValue) return;
    if (isTokenExpired(event.newValue, 60)) return;
    this.finishRenew();
  };

  private checkToken() {
    const left = this.auth.backendTokenSecondsLeft();
    if (left === null) return;
    if (left <= 0) {
      this.renewPrompt.set(null);
      this.session.showExpired();
      return;
    }
    if (left > 180) {
      this.warnDismissed = false;
      this.finalDismissed = false;
      return;
    }
    if (left <= 60 && !this.finalDismissed) {
      this.prompt('final');
    } else if (left > 60 && !this.warnDismissed) {
      this.prompt('warn');
    }
  }

  private prompt(mode: 'warn' | 'final') {
    if (this.renewPrompt() === null) {
      this.promptedToken = localStorage.getItem('access_token');
    }
    this.renewPrompt.set(mode);
  }

  async confirmRenew() {
    try {
      // 多分頁同時按確定時，用 Web Locks 排隊；後到的分頁直接沿用先到的結果
      const locks = (navigator as Navigator & { locks?: LockManager }).locks;
      if (locks) {
        await locks.request('token-refresh', async () => {
          if (this.alreadyRenewed()) return;
          await firstValueFrom(this.auth.refreshToken());
        });
      } else if (!this.alreadyRenewed()) {
        await firstValueFrom(this.auth.refreshToken());
      }
      this.finishRenew();
    } catch {
      this.renewPrompt.set(null);
      this.session.showExpired();
    }
  }

  /** 別的 tab 已把 token 換新，就不要再用舊 refresh token 換一次 */
  private alreadyRenewed(): boolean {
    const current = localStorage.getItem('access_token');
    return !!current && current !== this.promptedToken && !isTokenExpired(current, 60);
  }

  dismissRenew() {
    if (this.renewPrompt() === 'warn') this.warnDismissed = true;
    else this.finalDismissed = true;
    this.renewPrompt.set(null);
  }

  private finishRenew() {
    this.warnDismissed = false;
    this.finalDismissed = false;
    this.renewPrompt.set(null);
  }
}
