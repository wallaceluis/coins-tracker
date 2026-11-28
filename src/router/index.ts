import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/alertas', name: 'alerts', component: () => import('../views/ManageAlertsView.vue') },
    { path: '/carteira', name: 'portfolio', component: () => import('../views/PortfolioView.vue') },
  ],
})

export default router
