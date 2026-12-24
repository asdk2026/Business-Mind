/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "2abda55090991450a4ec09bd11e3e2d7"
  }, {
    "url": "pwa-512x512.png",
    "revision": "5017e03c8b984d85fce578c54d914dff"
  }, {
    "url": "pwa-192x192.png",
    "revision": "cf1d7a02d92f2574a03d6eb94643a471"
  }, {
    "url": "index.html",
    "revision": "7e138fd5b74b5e2b8f30c8fb9de50f1f"
  }, {
    "url": "icon.svg",
    "revision": "8e3ee6f62b9d89827afc5ae7c8085bf2"
  }, {
    "url": "favicon.ico",
    "revision": "9e254d1ae08c37e8821111aab35926d1"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "4b908978885edce764f6df893cdb7ce9"
  }, {
    "url": "assets/index-aWUxrmG7.js",
    "revision": null
  }, {
    "url": "assets/index-BeHYwRWE.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "4b908978885edce764f6df893cdb7ce9"
  }, {
    "url": "favicon.ico",
    "revision": "9e254d1ae08c37e8821111aab35926d1"
  }, {
    "url": "icon.svg",
    "revision": "8e3ee6f62b9d89827afc5ae7c8085bf2"
  }, {
    "url": "pwa-192x192.png",
    "revision": "cf1d7a02d92f2574a03d6eb94643a471"
  }, {
    "url": "pwa-512x512.png",
    "revision": "5017e03c8b984d85fce578c54d914dff"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "2abda55090991450a4ec09bd11e3e2d7"
  }, {
    "url": "manifest.webmanifest",
    "revision": "0c20fe866423417af2543453dc7a28f9"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
