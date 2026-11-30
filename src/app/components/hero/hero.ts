import { Component, signal, OnInit, OnDestroy } from '@angular/core';
import { ApiService } from '../../services/api.service';

interface Slide {
  image: string;
  mobile_image?: string;
  title: string;
  subtitle: string;
  link_url?: string;
  is_event?: boolean;
}

@Component({
  selector: 'app-hero',
  imports: [],
  templateUrl: './hero.html',
  styleUrl: './hero.scss',
})
export class Hero implements OnInit, OnDestroy {
  slides = signal<Slide[]>([]);
  currentIndex = signal(0);
  private intervalMs = 5000;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  private touchStartX = 0;
  private touchStartY = 0;
  private readonly swipeThreshold = 40;
  private suppressClickUntil = 0;

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.api.get<{
      banners: { image_url: string; mobile_image_url: string | null; title: string | null; subtitle: string | null; link_url: string | null }[];
      announcements: { title: string; content: string; published_at: string }[];
      banner_interval_seconds: number;
    }>('/homepage').subscribe({
      next: (data) => {
        this.intervalMs = Math.max(3000, Math.min(10000, (data.banner_interval_seconds || 5) * 1000));
        const bannerSlides: Slide[] = data.banners.map((b) => ({
          image: b.image_url,
          mobile_image: b.mobile_image_url || undefined,
          title: b.title || '',
          subtitle: b.subtitle || '',
          link_url: b.link_url || undefined,
        }));
        const eventSlides: Slide[] = data.announcements.map((a) => ({
          image: '',
          title: '最新活動',
          subtitle: '',
          link_url: undefined,
          is_event: true,
        }));
        const all = [...bannerSlides, ...eventSlides];
        if (all.length > 0) {
          this.slides.set(all);
          this.startAutoPlay();
        }
      },
    });
  }

  ngOnDestroy() {
    this.stopAutoPlay();
  }

  startAutoPlay() {
    this.stopAutoPlay();
    if (this.slides().length <= 1) return;
    this.intervalId = setInterval(() => {
      this.currentIndex.update(i => (i + 1) % this.slides().length);
    }, this.intervalMs);
  }

  stopAutoPlay() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  onTouchStart(event: TouchEvent) {
    if (event.touches.length !== 1) return;
    this.touchStartX = event.touches[0].clientX;
    this.touchStartY = event.touches[0].clientY;
  }

  onTouchEnd(event: TouchEvent) {
    // 多指手勢（縮放）殘留座標會誤判，等手指全放開才算
    if (event.touches.length > 0 || event.changedTouches.length === 0) return;
    if (this.slides().length <= 1) return;

    const dx = event.changedTouches[0].clientX - this.touchStartX;
    const dy = event.changedTouches[0].clientY - this.touchStartY;
    // 水平位移要過門檻且大於垂直位移，避免上下捲動被當成換圖
    if (Math.abs(dx) <= this.swipeThreshold || Math.abs(dx) <= Math.abs(dy)) return;

    this.suppressClickUntil = Date.now() + 300;
    if (dx < 0) {
      this.next();
    } else {
      this.prev();
    }
  }

  goTo(index: number) {
    this.currentIndex.set(index);
    this.startAutoPlay();
  }

  prev() {
    if (this.slides().length === 0) return;
    this.currentIndex.update(i => (i === 0 ? this.slides().length - 1 : i - 1));
    this.startAutoPlay();
  }

  next() {
    if (this.slides().length === 0) return;
    this.currentIndex.update(i => (i + 1) % this.slides().length);
    this.startAutoPlay();
  }

  clickSlide(s?: Slide) {
    if (!s || Date.now() < this.suppressClickUntil) return;
    if (s.link_url) {
      window.open(s.link_url, '_blank');
    }
  }
}