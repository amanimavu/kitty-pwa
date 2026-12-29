import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'tabs',
    loadComponent: () => import('./tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'home',
        loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'members',
        loadComponent: () => import('./members/members.page').then((m) => m.MembersPage),
      },
      {
        path: 'contributions',
        loadComponent: () => import('./contributions/contributions.page').then((m) => m.ContributionsPage),
      },
      {
        path: 'debts/:debtId/pay',
        loadComponent: () => import('./debts/debt-payment.page').then((m) => m.DebtPaymentPage),
      },
      {
        path: 'debts/:debtId',
        loadComponent: () => import('./debts/debt-detail.page').then((m) => m.DebtDetailPage),
      },
      {
        path: 'debts',
        loadComponent: () => import('./debts/debts.page').then((m) => m.DebtsPage),
      },
      {
        path: 'more',
        loadComponent: () => import('./more/more.page').then((m) => m.MorePage),
      },
      {
        path: '',
        redirectTo: 'home',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: '',
    redirectTo: 'tabs',
    pathMatch: 'full',
  },
  {
    path: '**',
    redirectTo: 'tabs',
  },
];
