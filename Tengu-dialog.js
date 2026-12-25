/**
 * ============================================================================
 * Tengu — 天狗
 * All-in-one wiki moderation tool — Dialogue module
 * ============================================================================
 * PURPOSE:
 * Provides the modal overlay stack, light/dark theme management, keyboard
 * close/fail-safe listeners, dialogue frame builder used across Tengu, and the
 * seasonal decoration shown on the main window.
 *
 * CONSUMER AND EXPOSED INTERFACE:
 * Loaded by [[Pengguna:Rachmat04/Tengu.js]] before initialisation. Exposes
 * window.TenguDialog.create(), returning { getTheme, setTheme,
 * createOverlay, createDialog }.
 *
 * DEPENDENCIES:
 * MediaWiki core (mw.html.escape) and browser DOM / Web Storage APIs.
 *
 * REPOSITORY:
 * https://github.com/Rachmat04/Tengu
 * ============================================================================
 */
// <nowiki>
(function () {
  "use strict";

  window.TenguDialog = {
    create: function () {
      let escListenerBound = false;
      const overlayStack = [];

      // Light/dark theme. Defaults to a saved preference if one exists,
      // otherwise falls back to the browser's prefers-color-scheme setting.
      let theme = "light";
      try {
        const storedTheme = localStorage.getItem("tengu-theme");
        if (storedTheme === "dark" || storedTheme === "light") {
          theme = storedTheme;
        } else if (
          window.matchMedia &&
          window.matchMedia("(prefers-color-scheme: dark)").matches
        ) {
          theme = "dark";
        }
      } catch (e) {
        // Storage unavailable; keep the "light" default.
      }

      function getTheme() {
        return theme;
      }

      function createOverlay() {
        const overlay = document.createElement("div");
        overlay.className =
          "tng-overlay" + (theme === "dark" ? " tng-theme-dark" : "");
        document.body.appendChild(overlay);

        // Detaches the overlay from the DOM and removes it from the active
        // stack without triggering any dialogue onClose callback.
        overlay.detach = function () {
          overlay.remove();
          const idx = overlayStack.indexOf(overlay);
          if (idx > -1) overlayStack.splice(idx, 1);
        };

        overlay.closeHandler = overlay.detach;

        overlayStack.push(overlay);

        // Register the Escape key listener once, the first time an overlay is created.
        // Escape closes only the topmost overlay/dialogue, same as before.
        //
        // A separate fail-safe shortcut, Ctrl+Alt+Shift+Backspace, is also
        // registered here. Unlike Escape, it force-closes every open Tengu
        // overlay in one step, regardless of which dialogue (if any) is
        // currently focused, and does not rely on any section-specific
        // handler being responsive. This is intended only as an emergency
        // exit if Tengu becomes unresponsive; it is not part of normal
        // operation. The key combination was chosen because it is unlikely
        // to collide with MediaWiki or browser shortcuts.
        if (!escListenerBound) {
          escListenerBound = true;
          document.addEventListener(
            "keydown",
            function (e) {
              if (e.key === "Escape" || e.keyCode === 27) {
                e.preventDefault();
                e.stopPropagation();
                const top = overlayStack[overlayStack.length - 1];
                if (top) {
                  top.closeHandler();
                }
                return;
              }
              // Fail-safe force-close: Ctrl+Alt+Shift+Backspace.
              if (
                e.ctrlKey &&
                e.altKey &&
                e.shiftKey &&
                (e.key === "Backspace" || e.keyCode === 8)
              ) {
                e.preventDefault();
                e.stopPropagation();
                // Force-close every open overlay, topmost first, without
                // relying on each overlay's own closeHandler chain being
                // in a working state — remove directly from the DOM and
                // clear the stack.
                while (overlayStack.length) {
                  const ov = overlayStack.pop();
                  try {
                    if (ov.closeHandler) ov.closeHandler();
                    else ov.remove();
                  } catch (err) {
                    // If closeHandler itself is broken, fall back to a
                    // direct DOM removal so the fail-safe still works.
                    ov.remove();
                  }
                }
              }
            },
            true,
          );
        }

        return overlay;
      }

      // Updates the active theme, persists the choice, and immediately
      // re-themes every currently open dialogue (overlayStack may hold
      // more than one if a confirmation or info dialogue is stacked above
      // the main one).
      function setTheme(newTheme) {
        theme = newTheme === "dark" ? "dark" : "light";
        try {
          localStorage.setItem("tengu-theme", theme);
        } catch (e) {
          // Storage unavailable (e.g. private browsing); the choice still
          // applies for the rest of this session, just not persisted.
        }
        for (const ov of overlayStack) {
          ov.classList.add("tng-theme-transitioning");
          ov.classList.toggle("tng-theme-dark", theme === "dark");
          setTimeout(function () {
            ov.classList.remove("tng-theme-transitioning");
          }, 300);
        }
      }

      // Returns the season for the current month (northern-hemisphere
      // convention): winter Dec–Feb, spring Mar–May, summer Jun–Aug,
      // autumn Sep–Nov.
      function getSeason() {
        const month = new Date().getMonth();
        if (month === 11 || month <= 1) return "winter";
        if (month <= 4) return "spring";
        if (month <= 7) return "summer";
        return "autumn";
      }

      // Returns the SVG markup for one small seasonal motif. All shapes use
      // currentColor, so the colour comes from .tng-season-* in Tengu.css.
      function seasonMotif(season, i, x, y, s) {
        const t = "translate(" + x + " " + y + ") scale(" + s + ")";
        const rot = (i * 53) % 360;
        let k;
        let out;
        if (season === "winter") {
          return (
            '<g transform="' +
            t +
            " rotate(" +
            i * 15 +
            ')" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round">' +
            '<path d="M-6 0H6M-3 -5.2L3 5.2M-3 5.2L3 -5.2"/></g>'
          );
        }
        if (season === "spring") {
          if (i % 2 === 0) {
            out =
              '<g transform="' +
              t +
              " rotate(" +
              rot +
              ')" fill="currentColor"><g fill-opacity=".55">';
            for (k = 0; k < 5; k++) {
              out +=
                '<ellipse cx="0" cy="-3.6" rx="2.2" ry="3" transform="rotate(' +
                k * 72 +
                ')"/>';
            }
            return out + '</g><circle r="1.6"/></g>';
          }
          return (
            '<g transform="' +
            t +
            " rotate(" +
            rot +
            ')"><ellipse rx="1.8" ry="3.2" fill="currentColor" fill-opacity=".6"/></g>'
          );
        }
        if (season === "summer") {
          if (i % 2 === 0) {
            out =
              '<g transform="' +
              t +
              '" fill="currentColor"><circle r="3.2" fill-opacity=".6"/>' +
              '<g stroke="currentColor" stroke-width="1" stroke-linecap="round">';
            for (k = 0; k < 8; k++) {
              out += '<path d="M0 -5V-7" transform="rotate(' + k * 45 + ')"/>';
            }
            return out + "</g></g>";
          }
          return (
            '<g transform="' +
            t +
            '" fill="currentColor" fill-opacity=".5">' +
            '<circle cx="-3.5" cy="1" r="3"/><circle cx="0.5" cy="-1.5" r="3.8"/>' +
            '<circle cx="4.5" cy="1" r="3"/><rect x="-6.5" y="1" width="11" height="3" rx="1.5"/></g>'
          );
        }
        // Autumn: falling leaf.
        return (
          '<g transform="' +
          t +
          " rotate(" +
          rot +
          ')"><path d="M0 -6C5 -3 5 3 0 6C-5 3 -5 -3 0 -6Z" fill="currentColor" fill-opacity=".55"/>' +
          '<path d="M0 -6V8" fill="none" stroke="currentColor" stroke-width=".8"/></g>'
        );
      }

      // Builds the seasonal decoration overlay: a garland at the top right
      // (beside the close button), a garland at the bottom right and bottom
      // left, and a thin dotted line down the right edge and along the
      // bottom edge that joins them into one design. The overlay ignores
      // pointer events, so it cannot block any control. The centre of the
      // window is left empty.
      function buildSeasonDecoration() {
        const season = getSeason();
        const ns = "http://www.w3.org/2000/svg";
        const wrap = document.createElement("div");
        wrap.className = "tng-season-deco tng-season-" + season;
        wrap.setAttribute("aria-hidden", "true");

        // Each entry is [x, y, scale].
        const topMotifs = [
          [22, 10, 0.8],
          [52, 18, 1.1],
          [88, 9, 0.7],
          [122, 16, 1],
          [150, 10, 0.8],
          [181, 36, 0.7],
        ];
        const bottomRightMotifs = [
          [30, 13, 0.7],
          [70, 12, 0.55],
          [110, 13, 0.8],
          [150, 12, 0.6],
          [181, 13, 0.75],
        ];
        const bottomLeftMotifs = [
          [10, 13, 0.75],
          [38, 12, 0.55],
          [70, 13, 0.8],
          [104, 12, 0.6],
        ];

        function makeSvg(cls, width, height, curve, motifs, offset) {
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("class", cls);
          svg.setAttribute("viewBox", "0 0 " + width + " " + height);
          svg.setAttribute("width", width);
          svg.setAttribute("height", height);
          let markup = curve
            ? '<path d="' +
              curve +
              '" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1 3" stroke-linecap="round"/>'
            : "";
          motifs.forEach(function (m, idx) {
            markup += seasonMotif(season, idx + offset, m[0], m[1], m[2]);
          });
          svg.innerHTML = markup;
          return svg;
        }

        wrap.appendChild(makeSvg("tng-season-top", 190, 46, "", topMotifs, 0));
        const edge = document.createElement("div");
        edge.className = "tng-season-edge";
        wrap.appendChild(edge);
        const baseline = document.createElement("div");
        baseline.className = "tng-season-baseline";
        wrap.appendChild(baseline);
        wrap.appendChild(
          makeSvg("tng-season-bottom-right", 190, 18, "", bottomRightMotifs, 1),
        );
        wrap.appendChild(
          makeSvg("tng-season-bottom-left", 120, 18, "", bottomLeftMotifs, 2),
        );
        return wrap;
      }

      // Stops wheel scrolling inside a dialogue from reaching the wiki page
      // underneath. The wheel event is allowed through only when an element
      // between the event target and the dialogue can still scroll in the
      // requested direction. Otherwise the default action is cancelled, so the
      // page does not scroll when the end of the content is reached, or when
      // the cursor is over the header, footer, or a non-scrollable area.
      // Touch scrolling is handled by overscroll-behavior in Tengu.css.
      function containWheelScroll(dialog) {
        function canScroll(el, dx, dy) {
          const style = window.getComputedStyle(el);
          if (dy !== 0 && /(auto|scroll)/.test(style.overflowY)) {
            const maxY = el.scrollHeight - el.clientHeight;
            if (maxY > 0) {
              if (dy < 0 && el.scrollTop > 0) return true;
              if (dy > 0 && el.scrollTop < maxY - 1) return true;
            }
          }
          if (dx !== 0 && /(auto|scroll)/.test(style.overflowX)) {
            const maxX = el.scrollWidth - el.clientWidth;
            if (maxX > 0) {
              if (dx < 0 && el.scrollLeft > 0) return true;
              if (dx > 0 && el.scrollLeft < maxX - 1) return true;
            }
          }
          return false;
        }

        dialog.addEventListener(
          "wheel",
          function (e) {
            // Leave pinch-zoom (Ctrl + wheel) to the browser.
            if (e.ctrlKey) return;
            let el = e.target instanceof Element ? e.target : dialog;
            while (el) {
              if (canScroll(el, e.deltaX, e.deltaY)) return;
              if (el === dialog) break;
              el = el.parentElement;
            }
            e.preventDefault();
          },
          { passive: false },
        );
      }

      function createDialog(opts) {
        const overlay = createOverlay();
        if (opts && opts.onClose) {
          const orig = overlay.closeHandler;
          overlay.closeHandler = function () {
            orig();
            opts.onClose();
          };
        }
        const dialog = document.createElement("div");
        dialog.className =
          "tng-dialog" + (opts && opts.child ? " tng-dialog-child" : "");
        const header = document.createElement("div");
        header.className = "tng-dialog-header";
        const headerLeft = document.createElement("div");
        headerLeft.className = "tng-dialog-header-left";
        headerLeft.innerHTML =
          (opts && opts.icon ? opts.icon + " " : "⛩️ ") +
          mw.html.escape((opts && opts.title) || "Tengu");
        const closeBtn = document.createElement("button");
        closeBtn.className = "tng-dialog-close";
        closeBtn.textContent = "✕";
        closeBtn.title = "Close";
        closeBtn.addEventListener("click", () => overlay.closeHandler());
        header.appendChild(headerLeft);
        header.appendChild(closeBtn);
        const body = document.createElement("div");
        body.className = "tng-dialog-body";
        const footer = document.createElement("div");
        footer.className = "tng-dialog-footer";
        dialog.appendChild(header);
        dialog.appendChild(body);
        dialog.appendChild(footer);
        // Seasonal decoration on the main window only. A failure here must
        // never stop the dialogue from opening.
        if (!(opts && opts.child)) {
          try {
            dialog.appendChild(buildSeasonDecoration());
          } catch (e) {
            // Decoration is optional; ignore.
          }
        }
        containWheelScroll(dialog);
        overlay.appendChild(dialog);
        // Intentionally no click-outside-to-close handler: clicking
        // anywhere outside the dialogue must not close or terminate
        // Tengu, so in-progress configuration or a running task is never
        // lost to an accidental outside click. Close via the ✕ button,
        // Escape, or (if unresponsive) the Ctrl+Alt+Shift+Backspace
        // fail-safe registered in createOverlay().
        return { overlay, dialog, body, footer };
      }

      return {
        getTheme: getTheme,
        setTheme: setTheme,
        createOverlay: createOverlay,
        createDialog: createDialog,
      };
    },
  };
})();
// </nowiki>
