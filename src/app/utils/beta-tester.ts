import { UserInfo } from '../services/auth.service';

// TODO(上線前移除): 測試階段白名單，只讓這兩個帳號看到「請假補課 / 訂餐」入口。
// 上線前刪除本檔、beta-tester.guard.ts，以及 navbar / student-profile / app.routes 的引用。
const BETA_USERNAMES = ['test_HS'];
const BETA_EMAILS = ['tim0880412@gmail.com'];

export function isBetaTester(user: UserInfo | null | undefined): boolean {
  if (!user) return false;
  return BETA_USERNAMES.includes(user.username || '') || BETA_EMAILS.includes(user.email || '');
}
