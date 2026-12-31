import { Routes } from '@angular/router';
import { Home } from './components/home/home';
import { Register } from './components/register/register';
import { RegisterDetails } from './components/register-details/register-details';
import { ForgotPassword } from './components/forgot-password/forgot-password';
import { ResetPassword } from './components/reset-password/reset-password';
import { Faculty } from './components/faculty/faculty';
import { StudentProfile } from './components/student-profile/student-profile';
import { EditProfile } from './components/edit-profile/edit-profile';
import { CommunicationBook } from './components/communication-book/communication-book';
import { CourseDetails } from './components/course-details/course-details';
import { LeaveMakeup } from './components/leave-makeup/leave-makeup';
import { MealOrder } from './components/meal-order/meal-order';
import { AdminLayout } from './components/admin/layout/layout';
import { AdminBanners } from './components/admin/banners/banners';
import { AdminAboutCards } from './components/admin/about-cards/about-cards';
import { AdminTeachers } from './components/admin/teachers/teachers';
import { AdminHonors } from './components/admin/honors/honors';
import { AdminCommunication } from './components/admin/communication/communication';
import { AdminLeaves } from './components/admin/leaves/leaves';
import { AdminCourses } from './components/admin/courses/courses';
import { AdminEnrollments } from './components/admin/enrollments/enrollments';
import { AdminStudentRegistrations } from './components/admin/student-registrations/student-registrations';
import { AdminUsers } from './components/admin/admin-users/admin-users';
import { AdminAccounts } from './components/admin/accounts/accounts';
import { AdminBranches } from './components/admin/branches/branches';
import { AdminMakeupRooms } from './components/admin/makeup-rooms/makeup-rooms';
import { AuthGuard } from './guards/auth.guard';
import { AdminOnlyGuard } from './guards/admin-only.guard';
import { StudentAuthGuard } from './guards/student-auth.guard';
import { BetaTesterGuard } from './guards/beta-tester.guard';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'register', component: Register },
  { path: 'register-details', component: RegisterDetails },
  { path: 'forgot-password', component: ForgotPassword },
  { path: 'reset-password', component: ResetPassword },
  { path: 'faculty', component: Faculty },
  { path: 'student', component: StudentProfile, canActivate: [StudentAuthGuard] },
  { path: 'edit-profile', component: EditProfile, canActivate: [StudentAuthGuard] },
  { path: 'communication-book', component: CommunicationBook, canActivate: [StudentAuthGuard] },
  { path: 'course-details', component: CourseDetails },
  // TODO(上線前移除): 測試白名單 BetaTesterGuard（請假補課、訂餐）
  { path: 'leave-makeup', component: LeaveMakeup, canActivate: [StudentAuthGuard, BetaTesterGuard] },
  { path: 'meal-order', component: MealOrder, canActivate: [StudentAuthGuard, BetaTesterGuard] },
  { path: 'order', redirectTo: '/student' },
  {
    path: 'admin',
    component: AdminLayout,
    canActivate: [AuthGuard],
    children: [
      { path: '', redirectTo: 'banners', pathMatch: 'full' },
      { path: 'banners', component: AdminBanners },
      { path: 'about-cards', component: AdminAboutCards },
      { path: 'teachers', component: AdminTeachers },
      { path: 'honors', component: AdminHonors },
      { path: 'users', component: AdminUsers, canActivate: [AdminOnlyGuard] },
      { path: 'accounts', component: AdminAccounts },
      { path: 'branches', component: AdminBranches },
      { path: 'makeup-rooms', component: AdminMakeupRooms },
      { path: 'courses', component: AdminCourses },
      { path: 'enrollments', component: AdminEnrollments },
      { path: 'student-registrations', component: AdminStudentRegistrations },
      { path: 'communication', component: AdminCommunication },
      { path: 'leaves', component: AdminLeaves },
      { path: 'attendance', loadComponent: () => import('./components/admin/attendance/attendance').then((m) => m.AdminAttendance) },
      { path: 'meals', loadComponent: () => import('./components/admin/meals/meals').then((m) => m.AdminMeals) },
    ],
  },
  { path: '**', redirectTo: '' }
];
