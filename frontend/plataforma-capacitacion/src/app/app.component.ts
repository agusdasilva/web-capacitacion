import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './core/services/auth.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
  host: { '[class.crm-page]': 'isDemo' },
  standalone: false
})
export class AppComponent {
  title = 'plataforma-capacitacion';
  constructor(private router: Router, private auth: AuthService) {}
  get isDemo(): boolean { return this.router.url.startsWith('/crm-demo'); }

  get showSessionControls(): boolean {
    return this.auth.isLoggedIn() && !this.router.isActive('/auth/login', {
      paths: 'exact',
      queryParams: 'ignored',
      matrixParams: 'ignored',
      fragment: 'ignored'
    });
  }
}
