import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { isBetaTester } from '../utils/beta-tester';

// TODO(上線前移除): 測試白名單守衛，直接打 URL 也會被擋回學生專區。
@Injectable({ providedIn: 'root' })
export class BetaTesterGuard implements CanActivate {
  constructor(
    private auth: AuthService,
    private router: Router,
  ) {}

  canActivate(): boolean {
    if (isBetaTester(this.auth.currentUser())) return true;
    this.router.navigate(['/student']);
    return false;
  }
}
