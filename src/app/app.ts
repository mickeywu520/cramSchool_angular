import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SessionService } from './services/session.service';
import { AppDialog } from './components/dialog/dialog';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AppDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('cram-school');

  constructor(protected session: SessionService) {}
}
