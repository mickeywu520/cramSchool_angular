import { Injectable, signal } from '@angular/core';

export type DialogType = 'success' | 'error' | 'info' | 'confirm';

export interface DialogState {
  type: DialogType;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
}

@Injectable({ providedIn: 'root' })
export class DialogService {
  readonly dialog = signal<DialogState | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private confirmResolver: ((ok: boolean) => void) | null = null;

  success(message: string, title = '完成') {
    this.show('success', title, message);
  }

  error(message: string, title = '發生錯誤') {
    this.show('error', title, message);
  }

  info(message: string, title = '提示') {
    this.show('info', title, message);
  }

  /** 客製確認彈窗；取消／點背景／按 Esc 都回傳 false */
  confirm(
    message: string,
    title = '確認',
    confirmText = '確定',
    cancelText = '取消'
  ): Promise<boolean> {
    this.confirmResolver?.(false);
    this.clearTimer();
    this.dialog.set({ type: 'confirm', title, message, confirmText, cancelText });
    return new Promise(resolve => { this.confirmResolver = resolve; });
  }

  answer(ok: boolean) {
    const resolve = this.confirmResolver;
    this.confirmResolver = null;
    this.dialog.set(null);
    resolve?.(ok);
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
    const resolve = this.confirmResolver;
    this.confirmResolver = null;
    this.dialog.set(null);
    resolve?.(false);
  }

  private clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
