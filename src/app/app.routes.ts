import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { canCreatePostsGuard } from './guards/can-create-posts.guard';
import { canCreateExperiencesGuard } from './guards/can-create-experiences.guard';
import { canCreateHubGuard } from './guards/can-create-hub.guard';
import { adminGuard } from './modules/admin/admin.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: 'home', loadComponent: () => import('./modules/home/home.page').then(m => m.HomePage) },
  { path: 'discovery', loadComponent: () => import('./modules/discovery/discovery.page').then(m => m.DiscoveryPage) },
  {
    path: 'discovery/topics',
    loadComponent: () => import('./modules/discovery/topics/topics.page').then(m => m.DiscoveryTopicsPage),
  },
  {
    path: 'discovery/search',
    loadComponent: () => import('./modules/discovery/search/search.page').then(m => m.DiscoverySearchPage),
  },
  {
    path: 'discovery/topics/:slug',
    loadComponent: () => import('./modules/discovery/topics/detail/detail.page').then(m => m.DiscoveryTopicDetailPage),
  },
  {
    path: 'experiencias',
    loadComponent: () =>
      import('./modules/experiences/experiences.page').then((m) => m.ExperiencesPage),
  },
  {
    path: 'experiencias/:slug',
    loadComponent: () =>
      import('./modules/experiences/detail/experience-detail.page').then(
        (m) => m.ExperienceDetailPage,
      ),
  },
  {
    path: 'criar-experiencia',
    loadComponent: () =>
      import('./modules/experiences/create-experience/create-experience.page').then(
        (m) => m.CreateExperiencePage,
      ),
    canActivate: [authGuard, canCreateExperiencesGuard],
  },
  {
    path: 'minhas-experiencias',
    loadComponent: () =>
      import('./modules/experiences/my-experiences/my-experiences.page').then(
        (m) => m.MyExperiencesPage,
      ),
    canActivate: [authGuard, canCreateExperiencesGuard],
  },
  {
    path: 'minhas-experiencias/:id/editar',
    loadComponent: () =>
      import('./modules/experiences/edit-experience/edit-experience.page').then(
        (m) => m.EditExperiencePage,
      ),
    canActivate: [authGuard, canCreateExperiencesGuard],
  },
  { path: 'artigos/:categorySlug/:slug', loadComponent: () => import('./modules/news/news.page').then(m => m.NewsPageComponent) },
  {
    path: 'criar-postagem',
    loadComponent: () =>
      import('./modules/create-post/create-post.page').then((m) => m.CreatePostPage),
    canActivate: [authGuard, canCreateHubGuard],
  },
  {
    path: 'minhas-postagens',
    loadComponent: () =>
      import('./modules/my-posts/my-posts.page').then((m) => m.MyPostsPage),
    canActivate: [authGuard, canCreatePostsGuard],
  },
  {
    path: 'minhas-postagens/:id/editar',
    loadComponent: () =>
      import('./modules/my-posts/edit-post.page').then((m) => m.EditPostPage),
    canActivate: [authGuard, canCreatePostsGuard],
  },
  { path: 'login', loadComponent: () => import('./modules/login/login.page').then(m => m.LoginPage) },
  { path: 'login/email', loadComponent: () => import('./modules/login/login-email.page').then(m => m.LoginEmailPage) },
  { path: 'login/forgot-password', loadComponent: () => import('./modules/login/forgot-password.page').then(m => m.ForgotPasswordPage) },
  { path: 'signup', loadComponent: () => import('./modules/signup/signup.page').then(m => m.SignupPage) },
  {
    path: 'favorites',
    loadComponent: () => import('./modules/favorites/favorites.page').then(m => m.FavoritesPage),
    canActivate: [authGuard],
  },
  {
    path: 'favorites/:folderId',
    loadComponent: () => import('./modules/favorites/category/category.page').then(m => m.CategoryPage),
    canActivate: [authGuard],
  },
  {
    path: 'profile/edit',
    loadComponent: () =>
      import('./modules/profile/edit-profile/edit-profile.page').then((m) => m.EditProfilePage),
    canActivate: [authGuard],
  },
  {
    path: 'profile',
    loadComponent: () => import('./modules/profile/profile.page').then(m => m.ProfilePage),
    canActivate: [authGuard],
  },
  {
    path: 'frequencia',
    loadComponent: () => import('./modules/frequencia/frequencia.page').then(m => m.FrequenciaPage),
  },
  {
    path: 'missions',
    loadComponent: () => import('./modules/missions/missions.page').then(m => m.MissionsPage),
  },
  {
    path: 'qr/:code',
    loadComponent: () => import('./modules/qr/qr-redeem.page').then((m) => m.QrRedeemPage),
  },
  {
    path: 'politica-de-privacidade',
    loadComponent: () =>
      import('./modules/legal/privacy-policy/privacy-policy.page').then((m) => m.PrivacyPolicyPage),
  },
  {
    path: 'termos-de-uso',
    loadComponent: () =>
      import('./modules/legal/terms-of-use/terms-of-use.page').then((m) => m.TermsOfUsePage),
  },
  {
    path: 'sobre-nos',
    loadComponent: () =>
      import('./modules/legal/about/about.page').then((m) => m.AboutPage),
  },
  {
    path: 'contato',
    loadComponent: () =>
      import('./modules/legal/contact/contact.page').then((m) => m.ContactPage),
  },
  {
    path: 'admin',
    canActivate: [authGuard, adminGuard],
    loadChildren: () => import('./modules/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: '**',
    loadComponent: () =>
      import('./modules/not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
