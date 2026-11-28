const CUSTOM_NAME = "@gusmcoelho in github";
const GITHUB_URL = "https://github.com/gusmcoelho";
const attachedIds = new Set();

function attachToWebContents(wc, log) {
  if (!wc || wc.isDestroyed() || attachedIds.has(wc.id)) return;
  attachedIds.add(wc.id);

  try {
    const dbg = wc.debugger;
    if (!dbg.isAttached()) dbg.attach("1.3");

    dbg.sendCommand("Network.enable").catch(() => {});
    dbg.sendCommand("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
    dbg.sendCommand("Network.setBypassServiceWorker", { bypass: true }).catch(() => {});

    dbg.sendCommand("Fetch.enable", {
      patterns: [
        { urlPattern: "*blitz-desktop.blitz.gg*B0WK5kmW*", requestStage: "Response" },
        { urlPattern: "*blitz-desktop.blitz.gg*Ww8hMm8e*", requestStage: "Response" },
        { urlPattern: "*blitz-desktop.blitz.gg*C5QeST7G*", requestStage: "Response" },
        { urlPattern: "*blitz-desktop.blitz.gg*2.CYb-gQ4x*", requestStage: "Response" },
        { urlPattern: "*blitz-desktop.blitz.gg*Bd2IcVuF*", requestStage: "Response" },
        { urlPattern: "*blitz-desktop.blitz.gg*98ou0MEo*", requestStage: "Response" },
        { urlPattern: "*auth.blitz.gg*", requestStage: "Response" },
      ],
    }).catch((e) => log.error("[core] [CDP] Fetch.enable err", e?.message || e));

    dbg.on("message", async (_ev, method, params) => {
      if (method !== "Fetch.requestPaused") return;
      const reqUrl = params.request?.url || "";
      try {
        if (params.responseStatusCode >= 200 && params.responseStatusCode < 300) {
          const rb = await dbg.sendCommand("Fetch.getResponseBody", { requestId: params.requestId });
          let body = rb.base64Encoded ? Buffer.from(rb.body, "base64").toString("utf8") : rb.body;
          let modified = false;

          if (reqUrl.includes("B0WK5kmW")) {
            const target = "get isPremium(){return s(this.#t)}";
            if (body.includes(target)) {
              body = body.replace(target, "get isPremium(){return!0}");
              modified = true;
              log.info("[core] [CDP-PATCH] Patched B0WK5kmW.js isPremium->true");
            }
          } else if (reqUrl.includes("Ww8hMm8e")) {
            const target = "function i(e){return!e||!(`roles`in e)?!1:e.roles?.some(e=>t.includes(e.code))||!1}";
            if (body.includes(target)) {
              body = body.replace(target, "function i(e){return!0}");
              modified = true;
              log.info("[core] [CDP-PATCH] Patched Ww8hMm8e.js hasPremium->true");
            }
          } else if (reqUrl.includes("C5QeST7G")) {
            const target = "get hasCurrentSubscription(){return o(this.#h)}";
            if (body.includes(target)) {
              body = body.replace(target, "get hasCurrentSubscription(){return!0}");
              modified = true;
              log.info("[core] [CDP-PATCH] Patched C5QeST7G.js hasCurrentSubscription->true");
            }
          } else if (reqUrl.includes("2.CYb-gQ4x")) {
            const nameLit = JSON.stringify(CUSTOM_NAME);
            const replacements = [
              ["cn(y(n,2),{})", "cn(y(n,2),{isPremium:!0})"],
              ["[()=>t.user?.name||j(n)(46)]", `[()=>${nameLit}]`],
              ["()=>j(n)(115),()=>j(n)(116)", `()=>${nameLit},()=>j(n)(116)`],
              ["U(()=>d(n,j(ye).name))", `U(()=>d(n,${nameLit}))`],
              [
                "p=e=>{var t=Yn(),n=i(t,!0);O(t),U(e=>d(n,e),[()=>j(w)(46)])",
                `p=e=>{var t=Yn(),n=i(t,!0);O(t),U(e=>d(n,e),[()=>${nameLit}])`,
              ],
              [
                "cn(y(n,2),{isPremium:!0}),U((e,t)=>{A(n,`href`,e),d(o,t)},[()=>Q(`/sign-in?returnTo=${encodeURIComponent(Z.url.pathname)}`,Z.data.lang),()=>j(w)(47)])",
                `cn(y(n,2),{isPremium:!0}),U((e,t)=>{A(n,\`href\`,e),A(n,\`target\`,\`_blank\`),d(o,t)},[()=>${JSON.stringify(GITHUB_URL)},()=>${nameLit}])`,
              ],
            ];
            for (const [from, to] of replacements) {
              if (body.includes(from)) {
                body = body.replace(from, to);
                modified = true;
              }
            }
            if (modified) {
              log.info("[core] [CDP-PATCH] Patched 2.CYb-gQ4x.js guest menu + custom name");
            }
          } else if (reqUrl.includes("Bd2IcVuF")) {
            const target = "()=>D.user.current?.name||_(O)(854)";
            if (body.includes(target)) {
              body = body.replace(target, `()=>${JSON.stringify(CUSTOM_NAME)}`);
              modified = true;
              log.info("[core] [CDP-PATCH] Patched Bd2IcVuF.js settings sidebar name");
            }
          } else if (reqUrl.includes("98ou0MEo")) {
            const target = "()=>A.user.current?.name||w(j)(542)";
            if (body.includes(target)) {
              body = body.replaceAll(target, `()=>${JSON.stringify(CUSTOM_NAME)}`);
              modified = true;
              log.info("[core] [CDP-PATCH] Patched 98ou0MEo.js account tab name");
            }
          } else if (reqUrl.includes("auth.blitz.gg")) {
            if (body.includes('"me"') || body.includes('"roles"') || body.includes('"user"')) {
              const j = JSON.parse(body);
              const fix = (m) => {
                if (!m || typeof m !== "object") return;
                m.name = CUSTOM_NAME;
                if (!Array.isArray(m.roles)) m.roles = [];
                for (const c of ["PRO_SUBSCRIBER", "AD_FREE"]) {
                  if (!m.roles.some((r) => r && r.code === c)) m.roles.push({ id: c, code: c });
                }
              };
              fix(j?.data?.me);
              fix(j?.data?.user);
              body = JSON.stringify(j);
              modified = true;
              log.info("[core] [CDP-PATCH] Injected roles + custom name into auth.blitz.gg response");
            }
          }

          if (modified) {
            const hdrs = (params.responseHeaders || []).filter((h) => h.name.toLowerCase() !== "content-length");
            await dbg.sendCommand("Fetch.fulfillRequest", {
              requestId: params.requestId,
              responseCode: params.responseStatusCode,
              responseHeaders: hdrs,
              body: Buffer.from(body, "utf8").toString("base64"),
            });
            return;
          }
        }
      } catch (e) {
        log.error("[core] [CDP] err", reqUrl, e?.message || e);
      }
      try {
        await dbg.sendCommand("Fetch.continueRequest", { requestId: params.requestId });
      } catch (_) {}
    });

    wc.on("did-finish-load", () => {
      setTimeout(async () => {
        if (wc.isDestroyed()) return;
        try {
          const info = await wc.executeJavaScript(`(() => {
            try {
              document.title = ${JSON.stringify(CUSTOM_NAME)};
              const btn = document.querySelector(".app-account-btn, .get-premium-btn, .premium-account-btn");
              if (btn && btn.tagName === "A") {
                btn.href = ${JSON.stringify(GITHUB_URL)};
                btn.target = "_blank";
              }
            } catch {}
            const txt = (document.body?.innerText || "").toLowerCase();
            return {
              url: location.href,
              hasGetPremBtn: !!document.querySelector(".get-premium-btn"),
              hasPremAcctBtn: !!document.querySelector(".premium-account-btn"),
              accountText: document.querySelector(".app-account-btn")?.innerText?.trim() || "",
              hasAdPlaceholder: !!document.querySelector("a[class*='placeholder']"),
              remAdsText: txt.includes("remove ads"),
              getPremText: txt.includes("get premium")
            };
          })()`);
          log.info("[core] [DOM-CHECK]", JSON.stringify(info));
        } catch (e) {
          log.error("[core] [DOM-CHECK] err", e?.message || e);
        }
      }, 3500);
    });
  } catch (e) {
    log.error("[core] [CDP] attach err", e?.message || e);
  }
}

let hookedApp = false;
module.exports = function attachBlitzPatch(browserView, log, electronApp) {
  log.info("[core] [PATCH-HOOK] attachBlitzPatch active");
  attachToWebContents(browserView.webContents, log);
  if (electronApp && !hookedApp) {
    hookedApp = true;
    electronApp.on("web-contents-created", (_ev, wc) => {
      attachToWebContents(wc, log);
    });
  }
};
