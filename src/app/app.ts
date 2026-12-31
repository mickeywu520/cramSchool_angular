import { Component, OnDestroy, effect, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { SessionService } from './services/session.service';
import { AuthService } from './services/auth.service';
import { AppDialog } from './components/dialog/dialog';
import { isTokenExpired } from './utils/jwt';
import { environment } from '../environments/environment';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AppDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnDestroy {
  protected readonly title = signal('cram-school');
  /** 後台續命提示：只剩 1 分鐘時提示一次（12/11 客戶要求移除 3 分鐘那次） */
  renewPrompt = signal(false);
  /** 部署新版後，已開著的分頁顯示更新提示（12/17） */
  updateAvailable = signal(false);
  /** 家長登入後頁面左上角顯示版本（/student、/communication-book、/edit-profile、/meal-order） */
  appVersion = environment.version;
  showStudentVersion = signal(false);
  private finalDismissed = false;
  private promptedToken: string | null = null;
  private timer = setInterval(() => this.checkToken(), 10000);
  private currentVersionId: string | null = null;
  private versionTimer = setInterval(() => this.checkVersion(), 5 * 60 * 1000);
  private routerSub;

  constructor(protected session: SessionService, private auth: AuthService, router: Router) {
    window.addEventListener('storage', this.onStorage);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.checkVersion();
    this.showStudentVersion.set(this.isStudentPage(router.url));
    this.routerSub = router.events
      .pipe(filter(e => e instanceof NavigationEnd))
      .subscribe(e => this.showStudentVersion.set(this.isStudentPage((e as NavigationEnd).urlAfterRedirects)));
    // 被強制登出（401 或 token 到期）時，未按確認／取消的續命彈窗要一起關掉
    effect(() => {
      if (this.session.expired()) this.renewPrompt.set(false);
    });
  }

  ngOnDestroy() {
    clearInterval(this.timer);
    clearInterval(this.versionTimer);
    this.routerSub.unsubscribe();
    window.removeEventListener('storage', this.onStorage);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private isStudentPage(url: string): boolean {
    const path = url.split(/[?#]/)[0];
    return ['/student', '/communication-book', '/edit-profile', '/meal-order'].includes(path);
  }

  private onVisibility = () => {
    if (document.visibilityState === 'visible') this.checkVersion();
  };

  private async checkVersion() {
    if (this.updateAvailable()) return;
    try {
      const res = await fetch('version.json', { cache: 'no-store' });
      if (!res.ok) return;
      const id = (await res.json())?.id;
      if (!id) return;
      if (!this.currentVersionId) {
        this.currentVersionId = id;
        return;
      }
      // 正在輸入表單時不跳提示，等下一次檢查或切回分頁再顯示
      if (id !== this.currentVersionId && !this.isEditing()) this.updateAvailable.set(true);
    } catch {
      // 離線或本機開發沒有 version.json，略過
    }
  }

  private isEditing(): boolean {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
  }

  reloadForUpdate() {
    location.reload();
  }

  /** 其他分頁續命成功：本頁直接關掉彈窗，沿用新 token */
  private onStorage = (event: StorageEvent) => {
    if (event.key !== 'access_token' || !event.newValue) return;
    if (isTokenExpired(event.newValue, 60)) return;
    this.finishRenew();
  };

  private checkToken() {
    const left = this.auth.backendTokenSecondsLeft();
    if (left === null) {
      // 已登出（token 被清掉）就不要留著彈窗
      this.renewPrompt.set(false);
      return;
    }
    if (left <= 0) {
      this.renewPrompt.set(false);
      this.session.showExpired();
      return;
    }
    if (left > 60) {
      this.finalDismissed = false;
      return;
    }
    if (!this.finalDismissed) this.prompt();
  }

  private prompt() {
    if (!this.renewPrompt()) {
      this.promptedToken = localStorage.getItem('access_token');
    }
    this.renewPrompt.set(true);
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
      this.renewPrompt.set(false);
      this.session.showExpired();
    }
  }

  /** 別的 tab 已把 token 換新，就不要再用舊 refresh token 換一次 */
  private alreadyRenewed(): boolean {
    const current = localStorage.getItem('access_token');
    return !!current && current !== this.promptedToken && !isTokenExpired(current, 60);
  }

  dismissRenew() {
    this.finalDismissed = true;
    this.renewPrompt.set(false);
  }

  private finishRenew() {
    this.finalDismissed = false;
    this.renewPrompt.set(false);
  }
}
