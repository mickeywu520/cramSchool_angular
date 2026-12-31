import { Component, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { environment } from '../../../../environments/environment';

interface MenuItem {
  path: string;
  icon: string;
  label: string;
  /** 只有 admin 看得到（目前是內部帳號管理） */
  adminOnly?: boolean;
  /** 尚未開發完成，側邊欄顯示提示 */
  wip?: boolean;
}

@Component({
  selector: 'app-admin-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class AdminLayout {
  sidebarOpen = signal(true);
  appVersion = environment.version;

  private readonly allMenuItems: MenuItem[] = [
    { path: '/admin/banners', icon: 'view_carousel', label: 'Banner 輪播管理' },
    { path: '/admin/about-cards', icon: 'dashboard_customize', label: '關於我們卡片' },
    { path: '/admin/teachers', icon: 'group', label: '師資介紹管理' },
    { path: '/admin/honors', icon: 'emoji_events', label: '歷年榜單管理' },
    { path: '/admin/branches', icon: 'business', label: '分校管理' },
    { path: '/admin/courses', icon: 'calendar_month', label: '課程管理' },
    { path: '/admin/enrollments', icon: 'assignment_ind', label: '選課管理' },
    { path: '/admin/student-registrations', icon: 'person_add', label: '報名註冊管理' },
    { path: '/admin/communication', icon: 'menu_book', label: '數位聯絡簿' },
    { path: '/admin/meals', icon: 'restaurant', label: '訂餐系統' },
    { path: '/admin/attendance', icon: 'fingerprint', label: '學生簽到記錄' },
    { path: '/admin/accounts', icon: 'manage_accounts', label: '家長/學生帳號管理' },
    { path: '/admin/users', icon: 'admin_panel_settings', label: '內部帳號管理', adminOnly: true },
    // 開發中的兩項固定排在最後
    { path: '/admin/makeup-rooms', icon: 'meeting_room', label: '補課教室', wip: true },
    { path: '/admin/leaves', icon: 'event_busy', label: '請假審核', wip: true },
  ];

  /** maintainer / user / teacher 看不到 admin 專屬項目 */
  get menuItems(): MenuItem[] {
    return this.allMenuItems.filter((m) => !m.adminOnly || this.auth.isAdmin);
  }

  constructor(
    public auth: AuthService,
    public router: Router,
  ) {}

  toggleSidebar() {
    this.sidebarOpen.update(v => !v);
  }

  logout() {
    this.auth.logout();
  }
}
