import { Routes } from '@angular/router';

export const demoRoutes: Routes = [
  {path: 'crm-demo', title: 'CRM de prueba | El Águila Sanitarios', loadComponent: () => import('./crm-demo.component').then(m => m.CrmDemoComponent)}
];
