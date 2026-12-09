import { Component, OnDestroy, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SessionService } from './services/session.service';
import { AuthService } from './services/auth.service';
import { AppDialog } from './components/dialog/dialog';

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
  private timer = setInterval(() => this.checkToken(), 10000);

  constructor(protected session: SessionService, private auth: AuthService) {}

  ngOnDestroy() {
    clearInterval(this.timer);
  }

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
      this.renewPrompt.set('final');
    } else if (left > 60 && !this.warnDismissed) {
      this.renewPrompt.set('warn');
    }
  }

  confirmRenew() {
    try {
      this.auth.refreshToken().subscribe({
        next: () => {
          this.warnDismissed = false;
          this.finalDismissed = false;
          this.renewPrompt.set(null);
        },
        error: () => {
          this.renewPrompt.set(null);
          this.session.showExpired();
        },
      });
    } catch {
      this.renewPrompt.set(null);
      this.session.showExpired();
    }
  }

  dismissRenew() {
    if (this.renewPrompt() === 'warn') this.warnDismissed = true;
    else this.finalDismissed = true;
    this.renewPrompt.set(null);
  }
}
