import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../services/api.service';
import { apiErrorMessage } from '../../../utils/api-error';

interface PunchEvent {
  id: number;
  event_id: string;
  student_id: number | null;
  student_name: string | null;
  card_number: string | null;
  occurred_at: string | null;
  classroom: string | null;
  event_code: string | null;
  class_attendance_id: number | null;
}

const EVENT_CODE_LABEL: Record<string, string> = {
  M11: '一般刷卡',
  M108: '人臉辨識',
  M03: '無效卡',
  M24: '開機',
};

@Component({
  selector: 'app-admin-attendance',
  imports: [FormsModule],
  templateUrl: './attendance.html',
})
export class AdminAttendance implements OnInit {
  punchDate = signal(new Date().toISOString().slice(0, 10));
  events = signal<PunchEvent[]>([]);
  loading = signal(false);
  error = signal('');

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.error.set('');
    this.api
      .get<PunchEvent[]>('/attendance/events', { punch_date: this.punchDate() })
      .subscribe({
        next: (rows) => {
          this.events.set(rows);
          this.loading.set(false);
        },
        error: (e) => {
          this.error.set(apiErrorMessage(e, '無法載入打卡紀錄'));
          this.loading.set(false);
        },
      });
  }

  timeOf(value: string | null): string {
    return value ? value.slice(11, 16) : '-';
  }

  eventLabel(code: string | null): string {
    if (!code) return '-';
    return EVENT_CODE_LABEL[code] ? `${code} ${EVENT_CODE_LABEL[code]}` : code;
  }

  studentCount(): number {
    return new Set(this.events().map((e) => e.student_id).filter((id) => id != null)).size;
  }

  classroomCount(): number {
    return new Set(this.events().map((e) => e.classroom).filter((c) => !!c)).size;
  }
}
