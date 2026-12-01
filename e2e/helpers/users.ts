/** Mirrors cityPenha-back/scripts/e2e-prepare.ts E2E_USERS */
export const E2E_USERS = {
  user: {
    uid: 'e2e-user-1',
    email: 'user@e2e.local',
    password: 'password123',
    name: 'E2E User',
  },
  admin: {
    uid: 'e2e-admin-1',
    email: 'admin@e2e.local',
    password: 'password123',
    name: 'E2E Admin',
  },
} as const;

export const E2E_POST = {
  id: 101,
  slug: 'post-101',
  categorySlug: 'geral',
  title: 'Post E2E 101',
} as const;

export function articlePath(): string {
  return `/artigos/${E2E_POST.categorySlug}/${E2E_POST.slug}`;
}
