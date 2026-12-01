#!/usr/bin/env node
/**
 * Minimal WordPress REST stub for Playwright E2E.
 * Point ENV_API_WORDPRESS at http://127.0.0.1:4010/wp-json/wp/v2
 */
import http from 'node:http';
import { URL } from 'node:url';

const PORT = Number(process.env.E2E_WP_STUB_PORT || 4010);
const PREFIX = '/wp-json/wp/v2';

const CATEGORY = {
  id: 1,
  name: 'Geral',
  slug: 'geral',
  count: 1,
};

const POST = {
  id: 101,
  date: '2026-01-15T12:00:00',
  slug: 'post-101',
  title: { rendered: 'Post E2E 101' },
  type: 'post',
  subtype: 'post',
  author: 1,
  tags: [],
  acf: { reading_time: 1 },
  categories: [CATEGORY.id],
  excerpt: { rendered: 'Resumo do post E2E.' },
  content: {
    // Tall enough to force scroll past 100% reading progress in Playwright.
    rendered: Array.from({ length: 40 }, (_, i) =>
      `<p style="margin:24px 0;line-height:1.6">Parágrafo E2E ${i + 1}. Conteúdo longo para leitura e XP.</p>`
    ).join(''),
  },
  _embedded: {
    'wp:featuredmedia': [
      {
        source_url: 'https://example.com/e2e-featured.jpg',
        media_details: {
          sizes: {
            large: {
              source_url: 'https://example.com/e2e-featured.jpg',
              width: 1200,
              height: 800,
            },
          },
        },
      },
    ],
    author: [
      {
        id: 1,
        name: 'Autor E2E',
        avatar_urls: { '96': 'https://example.com/avatar.jpg' },
      },
    ],
    self: [{ slug: 'post-101' }],
  },
};

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    ...extraHeaders,
  });
  res.end(payload);
}

function parsePath(reqUrl) {
  const u = new URL(reqUrl, `http://127.0.0.1:${PORT}`);
  if (!u.pathname.startsWith(PREFIX)) {
    return null;
  }
  const rest = u.pathname.slice(PREFIX.length) || '/';
  return { path: rest, query: u.searchParams };
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    });
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { code: 'method_not_allowed', message: 'Only GET' });
    return;
  }

  const parsed = parsePath(req.url || '/');
  if (!parsed) {
    sendJson(res, 404, { code: 'not_found', message: 'Not found' });
    return;
  }

  const { path, query } = parsed;

  if (path === '/posts' || path === '/posts/') {
    const slug = query.get('slug');
    if (slug) {
      sendJson(res, 200, slug === POST.slug ? [POST] : []);
      return;
    }
    const cat = query.get('categories');
    if (cat && Number(cat) !== CATEGORY.id) {
      sendJson(res, 200, []);
      return;
    }
    sendJson(res, 200, [POST]);
    return;
  }

  const postMatch = path.match(/^\/posts\/(\d+)\/?$/);
  if (postMatch) {
    const id = Number(postMatch[1]);
    if (id === POST.id) {
      sendJson(res, 200, POST);
      return;
    }
    sendJson(res, 404, { code: 'rest_post_invalid_id', message: 'Invalid post ID.' });
    return;
  }

  if (path === '/categories' || path === '/categories/') {
    const include = query.get('include');
    const slug = query.get('slug');
    if (slug) {
      sendJson(res, 200, slug === CATEGORY.slug ? [CATEGORY] : []);
      return;
    }
    if (include) {
      const ids = include.split(',').map((s) => Number(s.trim()));
      sendJson(
        res,
        200,
        ids.includes(CATEGORY.id) ? [CATEGORY] : []
      );
      return;
    }
    sendJson(res, 200, [CATEGORY], {
      'X-WP-Total': '1',
      'X-WP-TotalPages': '1',
    });
    return;
  }

  if (path === '/tags' || path === '/tags/') {
    sendJson(res, 200, []);
    return;
  }

  if (path === '/ads' || path === '/ads/') {
    sendJson(res, 200, []);
    return;
  }

  const adMatch = path.match(/^\/ads\/(\d+)\/?$/);
  if (adMatch) {
    sendJson(res, 404, { code: 'rest_post_invalid_id', message: 'Invalid ad ID.' });
    return;
  }

  sendJson(res, 404, { code: 'rest_no_route', message: `No route for ${path}` });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`WordPress E2E stub listening on http://127.0.0.1:${PORT}${PREFIX}`);
});
