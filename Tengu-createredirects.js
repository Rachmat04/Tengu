/**
 * ============================================================================
 * Tengu — 天狗
 * All-in-one wiki moderation tool — Create redirects module
 * ============================================================================
 * PURPOSE:
 * Executes the Create redirects workflow in work(). For each title in the
 * supplied list, it creates a redirect to the target page. Invalid titles,
 * duplicates, titles that already exist, and titles that match the target are
 * skipped and reported in the log. API errors are logged as failures, so a
 * skipped or failed title is never reported as created. Pages that do not use
 * the wikitext content model (for example Wikidata items and Wikifunctions
 * ZObjects) cannot hold a text redirect, so a target or title with such a
 * model is rejected or skipped with an explanation.
 *
 * CONSUMER AND EXPOSED INTERFACE:
 * Loaded by [[Pengguna:Rachmat04/Tengu.js]]. Exposes
 * window.TenguCreateRedirects.create(deps), returning
 * { createRedirectsTarget }.
 *
 * DEPENDENCIES:
 * MediaWiki title utility (window.mw.Title) and the apiGet, apiPost,
 * withToolTag, and formatApiError helpers passed in by Tengu.js.
 *
 * REPOSITORY:
 * https://github.com/Rachmat04/Tengu
 * ============================================================================
 */
// <nowiki>
(function () {
  "use strict";

  function create(deps) {
    const apiGet = deps.apiGet;
    const apiPost = deps.apiPost;
    const withToolTag = deps.withToolTag;
    const formatApiError = deps.formatApiError;

    // Returns the page entry from prop=info for one title.
    async function fetchPageInfo(title) {
      const data = await apiGet({
        action: "query",
        prop: "info",
        titles: title,
        formatversion: 2,
      });
      return data.query && data.query.pages && data.query.pages[0];
    }

    // Creates a redirect to targetVal for every title in
    // config.createRedirectsTitles.
    async function createRedirectsTarget(targetVal, config, callbacks) {
      const addLog = callbacks.addLog;
      const onCreated = callbacks.onCreated;
      const processedTitles = callbacks.processedTitles;
      const isAborted = callbacks.isAborted;
      const toolTag = callbacks.toolTag;
      const throttleMs = callbacks.throttleMs;
      const tag = "[Create redirects]";

      const targetObj = mw.Title.newFromText(targetVal);
      if (!targetObj || targetObj.getNamespaceId() < 0) {
        addLog(
          `${tag} Failed: "${targetVal}" is not a valid redirect target`,
          true,
        );
        return;
      }
      const targetText = targetObj.getPrefixedText();

      // Check the target once, before any redirect is created.
      try {
        const targetPage = await fetchPageInfo(targetText);
        if (!targetPage || targetPage.invalid || targetPage.missing) {
          addLog(
            `${tag} Failed: the target page "${targetText}" does not exist, so no redirects were created`,
            true,
          );
          return;
        }
        // A text redirect can only point to a wikitext page. Wikidata items
        // and Wikifunctions ZObjects use other content models.
        if (targetPage.contentmodel && targetPage.contentmodel !== "wikitext") {
          addLog(
            `${tag} Failed: the target page "${targetText}" uses the "${targetPage.contentmodel}" content model, which does not support text redirects (for example, Wikidata items and Wikifunctions ZObjects), so no redirects were created`,
            true,
          );
          return;
        }
        if (targetPage.redirect) {
          addLog(
            `${tag} The target page "${targetText}" is itself a redirect; the redirects created here will be double redirects`,
            "warn",
          );
        }
      } catch (e) {
        addLog(
          `${tag} Failed to check the target page "${targetText}": ${formatApiError(e)}`,
          true,
        );
        return;
      }

      // A redirect to a category needs a leading colon, otherwise the page
      // would be placed in that category instead of redirecting to it.
      const redirectText =
        "#REDIRECT [[" +
        (targetObj.getNamespaceId() === 14 ? ":" : "") +
        targetText +
        "]]";
      const summary = withToolTag(config.createRedirectsReason, toolTag);

      const titles = config.createRedirectsTitles || [];
      const seen = new Set();
      let created = 0;
      let skipped = 0;
      let failed = 0;

      for (const rawTitle of titles) {
        if (isAborted()) break;
        if (processedTitles.has(rawTitle)) continue;

        const skip = function (reason) {
          skipped++;
          addLog(`${tag} Skipped "${rawTitle}": ${reason}`, "warn");
          processedTitles.add(rawTitle);
        };

        const titleObj = mw.Title.newFromText(rawTitle);
        if (!titleObj) {
          skip("not a valid page title");
          continue;
        }
        if (titleObj.getFragment()) {
          skip("the title contains a section fragment (#)");
          continue;
        }
        if (titleObj.getNamespaceId() < 0) {
          skip("pages in the Special and Media namespaces cannot be edited");
          continue;
        }
        const titleText = titleObj.getPrefixedText();
        if (titleText === targetText) {
          skip("the title is the same as the target page");
          continue;
        }
        if (seen.has(titleText)) {
          skip("the title is listed more than once");
          continue;
        }
        seen.add(titleText);

        // Existence check.
        try {
          const existing = await fetchPageInfo(titleText);
          if (!existing || existing.invalid) {
            skip("not a valid page title");
            continue;
          }
          if (!existing.missing) {
            skip(
              "the page already exists" +
                (existing.redirect ? " (as a redirect)" : ""),
            );
            continue;
          }
          // The default content model of a missing title is reported by
          // prop=info. A non-wikitext title cannot hold a text redirect.
          if (existing.contentmodel && existing.contentmodel !== "wikitext") {
            skip(
              `titles in this namespace use the "${existing.contentmodel}" content model, which does not support text redirects`,
            );
            continue;
          }
        } catch (e) {
          failed++;
          addLog(
            `${tag} Failed to check whether "${titleText}" exists: ${formatApiError(e)}`,
            true,
          );
          processedTitles.add(rawTitle);
          await new Promise((resolve) => setTimeout(resolve, throttleMs));
          continue;
        }

        // Create the redirect. createonly makes the API refuse the edit if
        // the page was created by someone else in the meantime.
        try {
          const result = await apiPost({
            action: "edit",
            title: titleText,
            text: redirectText,
            summary: summary,
            createonly: 1,
          });
          const edit = result && result.edit;
          if (!edit || edit.result !== "Success") {
            failed++;
            addLog(
              `${tag} Failed to create "${titleText}": the edit was not confirmed as successful`,
              true,
            );
          } else {
            created++;
            addLog(
              `${tag} Created redirect: "${titleText}" → "${targetText}"` +
                (edit.newrevid ? " (revision " + edit.newrevid + ")" : ""),
            );
            onCreated();
          }
        } catch (e) {
          if (String(e).indexOf("articleexists") === 0) {
            skipped++;
            addLog(
              `${tag} Skipped "${titleText}": the page was created by someone else before the redirect could be saved`,
              "warn",
            );
          } else {
            failed++;
            addLog(
              `${tag} Failed to create "${titleText}": ${formatApiError(e)}`,
              true,
            );
          }
        }
        processedTitles.add(rawTitle);
        await new Promise((resolve) => setTimeout(resolve, throttleMs));
      }

      if (!isAborted()) {
        const notCreated = titles.length - created;
        addLog(
          `${tag} Finished: ${created} of ${titles.length} title(s) created, ${skipped} skipped, ${failed} failed`,
          notCreated > 0 ? "warn" : false,
          true,
        );
      }
    }

    return {
      createRedirectsTarget: createRedirectsTarget,
    };
  }

  window.TenguCreateRedirects = {
    create: create,
  };
})();
// </nowiki>
