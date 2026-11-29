import { Component, HostListener } from '@angular/core';
import { DialogService } from '../../services/dialog.service';

@Component({
  selector: 'app-dialog',
  imports: [],
  templateUrl: './dialog.html',
})
export class AppDialog {
  constructor(public dialog: DialogService) {}

  @HostListener('document:keydown.escape')
  onEsc() {
    this.dialog.close();
  }
}
