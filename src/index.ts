import { APP_CSS, APP_JS, ICON_SVG, appleTouchIconBytes } from './assets';
import { getAppConfig } from './config';
import { escapeHtml, htmlResponse, isHttpsRequest, isLocalDevHost, jsonResponse, redirectResponse } from './http';
import { handleAdminApiRoutes } from './routes/admin-api';
import { handleAdminUiRoutes } from './routes/admin-ui';
import { handleMemberRoutes } from './routes/member';
import type { Env } from './types';
import { DECORATIVE_TAG_SVG, HOLIDAY_GARLAND_SVG, STAR_8_SVG, renderDocument } from './views/layout';

function staticResponse(body: BodyInit, contentType: string, cacheControl = 'public, max-age=300, must-revalidate'): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

function renderNotFound(env: Env): Response {
  const cfg = getAppConfig(env);
  const organizerText = cfg.organizerName
    ? `${escapeHtml(cfg.organizerName)} sent you`
    : 'your organizer sent you';
  return htmlResponse(
    renderDocument({
      appTitle: cfg.appTitle,
      content: `<div class="centered">
        <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${escapeHtml(cfg.appTitle)}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
        ${HOLIDAY_GARLAND_SVG}
        ${DECORATIVE_TAG_SVG}
        <h1>We couldn't find that page.</h1>
        <p class="lead-body">Go back to your page, or open the link ${organizerText}.</p>
        <p><a href="/">Go to the start</a></p>
      </div>`,
    }),
    404
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      const { pathname } = url;
      const method = request.method.toUpperCase();

      // Plain HTTP is only for local dev. Production HTTP never issues or accepts cookies.
      if (!isHttpsRequest(request) && !isLocalDevHost(request)) {
        if (method === 'GET' || method === 'HEAD') {
          const httpsUrl = new URL(request.url);
          httpsUrl.protocol = 'https:';
          return redirectResponse(httpsUrl.toString(), 308);
        }
        return new Response('HTTPS required.', {
          status: 403,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }

      // Static bundled assets (single-module Worker)
      if (method === 'GET' || method === 'HEAD') {
        if (pathname === '/app.css') {
          return staticResponse(method === 'HEAD' ? '' : APP_CSS, 'text/css; charset=utf-8');
        }
        if (pathname === '/app.js') {
          return staticResponse(
            method === 'HEAD' ? '' : APP_JS,
            'application/javascript; charset=utf-8'
          );
        }
        if (pathname === '/icon.svg') {
          return staticResponse(method === 'HEAD' ? '' : ICON_SVG, 'image/svg+xml');
        }
        if (pathname === '/apple-touch-icon.png') {
          return staticResponse(method === 'HEAD' ? '' : appleTouchIconBytes(), 'image/png');
        }
      }

      // Machine Admin API (`/api/admin/*`)
      const adminApiRes = await handleAdminApiRoutes(request, env, url);
      if (adminApiRes) return adminApiRes;

      // Human Admin UI (`/admin`, `/admin/*`)
      const adminUiRes = await handleAdminUiRoutes(request, env, url);
      if (adminUiRes) return adminUiRes;

      // Member & Auth routes
      const memberRes = await handleMemberRoutes(request, env, url);
      if (memberRes) return memberRes;

      return renderNotFound(env);
    } catch {
      // Never log or expose cookies, tokens, stack traces, or match data
      const wantsJson =
        request.url.includes('/api/') ||
        (request.headers.get('Accept') ?? '').includes('application/json');
      if (wantsJson) {
        return jsonResponse({ error: 'Unable to finish that right now. Please try again.' }, 500);
      }
      const cfg = getAppConfig(env);
      const organizerText = cfg.organizerName ? escapeHtml(cfg.organizerName) : 'your organizer';
      return htmlResponse(
        renderDocument({
          appTitle: cfg.appTitle,
          content: `<div class="centered">
            <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${escapeHtml(cfg.appTitle)}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
            ${HOLIDAY_GARLAND_SVG}
            ${DECORATIVE_TAG_SVG}
            <h1>This page had trouble loading.</h1>
            <p class="lead-body">Wait a moment and try again. If it keeps happening, let ${organizerText} know.</p>
            <p><a href="/">Go to the start</a></p>
          </div>`,
        }),
        500
      );
    }
  },
} satisfies ExportedHandler<Env>;
