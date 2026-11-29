import { Injectable, signal } from '@angular/core';

export type DialogType = 'success' | 'error' | 'info';

export interface DialogState {
  type: DialogType;
  title: string;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class DialogService {
  readonly dialog = signal<DialogState | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  success(message: string, title = '完成') {
    this.show('success', title, message);
  }

  error(message: string, title = '發生錯誤') {
    this.show('error', title, message);
  }

  info(message: string, title = '提示') {
    this.show('info', title, message);
  }

  show(type: DialogType, title: string, message: string) {
    this.clearTimer();
    this.dialog.set({ type, title, message });
    // 成功訊息自動關閉；錯誤／提示留給使用者按確定
    if (type === 'success') {
      this.timer = setTimeout(() => this.close(), 2500);
    }
  }

  close() {
    this.clearTimer();
    this.dialog.set(null);
  }

  private clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
