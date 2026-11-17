import {registerRoute as workbox_routing_registerRoute} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-routing/registerRoute.mjs';
import {CacheableResponsePlugin as workbox_cacheable_response_CacheableResponsePlugin} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-cacheable-response/CacheableResponsePlugin.mjs';
import {ExpirationPlugin as workbox_expiration_ExpirationPlugin} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-expiration/ExpirationPlugin.mjs';
import {StaleWhileRevalidate as workbox_strategies_StaleWhileRevalidate} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-strategies/StaleWhileRevalidate.mjs';
import {CacheFirst as workbox_strategies_CacheFirst} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-strategies/CacheFirst.mjs';
import {precacheAndRoute as workbox_precaching_precacheAndRoute} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-precaching/precacheAndRoute.mjs';
import {cleanupOutdatedCaches as workbox_precaching_cleanupOutdatedCaches} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-precaching/cleanupOutdatedCaches.mjs';
import {NavigationRoute as workbox_routing_NavigationRoute} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-routing/NavigationRoute.mjs';
import {createHandlerBoundToURL as workbox_precaching_createHandlerBoundToURL} from 'C:/Users/YTC CHINTAPALLI/Desktop/AROGYA/client/node_modules/workbox-precaching/createHandlerBoundToURL.mjs';/**
 * Welcome to your Workbox-powered service worker!
 *
 * You'll need to register this file in your web app.
 * See https://goo.gl/nhQhGp
 *
 * The rest of the code is auto-generated. Please don't update this file
 * directly; instead, make changes to your Workbox build configuration
 * and re-run your build process.
 * See https://goo.gl/2aRDsh
 */




self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/**
 * The precacheAndRoute() method efficiently caches and responds to
 * requests for URLs in the manifest.
 * See https://goo.gl/S9QRab
 */
workbox_precaching_precacheAndRoute([
  {
    "url": "index.html",
    "revision": "bc751819ac105f93856b706f918bc88c"
  },
  {
    "url": "icons/icon-512.svg",
    "revision": "2cffa165f4c1cfb2577d600efb7980b2"
  },
  {
    "url": "icons/icon-192.svg",
    "revision": "979a8ca446ed832b84e1791824fd38d7"
  },
  {
    "url": "assets/workbox-window.prod.es5-BBnX5xw4.js",
    "revision": null
  },
  {
    "url": "assets/index-CZegZKPc.css",
    "revision": null
  },
  {
    "url": "assets/index-Bk7qXxfl.js",
    "revision": null
  },
  {
    "url": "assets/daily-esm-BD82y2fQ.js",
    "revision": null
  },
  {
    "url": "icons/icon-192.svg",
    "revision": "979a8ca446ed832b84e1791824fd38d7"
  },
  {
    "url": "icons/icon-512.svg",
    "revision": "2cffa165f4c1cfb2577d600efb7980b2"
  },
  {
    "url": "manifest.webmanifest",
    "revision": "324b0737774acd8151823ea2cf3ff767"
  }
], {});
workbox_precaching_cleanupOutdatedCaches();workbox_routing_registerRoute(new workbox_routing_NavigationRoute(workbox_precaching_createHandlerBoundToURL("/index.html")));
workbox_routing_registerRoute(({ url }) => url.pathname.startsWith("/api/v1/hospitals") || url.pathname.startsWith("/api/v1/doctors/") || url.pathname.startsWith("/api/v1/content"), new workbox_strategies_StaleWhileRevalidate({ "cacheName":"aarogya-readonly-api-v1", plugins: [new workbox_cacheable_response_CacheableResponsePlugin({ statuses: [ 200 ] }), new workbox_expiration_ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 604800 })] }), 'GET');
workbox_routing_registerRoute(({ request }) => ["image", "style", "script", "font"].includes(request.destination), new workbox_strategies_CacheFirst({ "cacheName":"aarogya-static-v1", plugins: [new workbox_cacheable_response_CacheableResponsePlugin({ statuses: [ 0, 200 ] }), new workbox_expiration_ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 2592000 })] }), 'GET');


