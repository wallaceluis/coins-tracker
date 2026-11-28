import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/alertas', name: 'alerts', component: () => import('../views/ManageAlertsView.vue') },
    { path: '/financas', name: 'finance', component: () => import('../views/FinanceView.vue') },
    // Destino do "Compartilhar" do Android (share_target do manifesto do PWA)
    {
      path: '/financas/compartilhar',
      name: 'share',
      component: () => import('../views/FinanceView.vue'),
    },
    {
      path: '/financas/convite/:code',
      name: 'invite',
      component: () => import('../views/InviteView.vue'),
    },
    { path: '/carteira', name: 'portfolio', component: () => import('../views/PortfolioView.vue') },
  ],
})

export default router
