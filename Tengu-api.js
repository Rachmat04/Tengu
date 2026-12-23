/**
 * ============================================================================
 * Tengu — 天狗
 * All-in-one wiki moderation tool — API helpers module
 * ============================================================================
 * PURPOSE:
 * Provides a shared mw.Api instance, promisified request wrappers (apiGet,
 * apiPost, apiRollback), and the pageExists() helper used across Tengu.js.
 * apiPost() rejects with a "captcha:" message when an edit response contains
 * a CAPTCHA challenge, so the caller reports the edit as not completed.
 *
 * CONSUMER AND EXPOSED INTERFACE:
 * Loaded by [[Pengguna:Rachmat04/Tengu.js]]. Exposes window.TenguAPI.create(),
 * returning { api, apiGet, apiPost, apiRollback, pageExists }.
 *
 * DEPENDENCIES:
 * MediaWiki ResourceLoader module "mediawiki.api" (window.mw.Api).
 * No dependencies on Tengu.js internals.
 *
 * REPOSITORY:
 * https://github.com/Rachmat04/Tengu
 * ============================================================================
 */
// <nowiki>
(function () {
  "use strict";

  function create() {
    const api = new mw.Api();

    // Message used when the API answers an edit with a CAPTCHA challenge.
    // The "captcha:" prefix is recognised by formatApiError() in Tengu-dom.js.
    const CAPTCHA_MESSAGE =
      "captcha: the API returned a CAPTCHA challenge, so the edit was not saved";

    // action=edit is expected to answer a CAPTCHA challenge with
    // HTTP 200, edit.result = "Failure" and an edit.captcha object, and no
    // "error" field. mw.Api therefore calls .done() for such a response, so
    // the response has to be inspected here.
    function hasCaptchaChallenge(result) {
      const edit = result && result.edit;
      return !!(edit && edit.captcha);
    }

    const apiGet = (params) =>
      new Promise((resolve, reject) => {
        api
          .get(params)
          .done(resolve)
          .fail((code, err) =>
            reject(
              code +
                (err && err.error && err.error.info
                  ? ": " + err.error.info
                  : ""),
            ),
          );
      });

    const apiPost = (params) =>
      new Promise((resolve, reject) => {
        api
          .postWithEditToken(params)
          .done(function (result) {
            if (hasCaptchaChallenge(result)) {
              reject(CAPTCHA_MESSAGE);
            } else {
              resolve(result);
            }
          })
          .fail((code, err) =>
            reject(
              code +
                (err && err.error && err.error.info
                  ? ": " + err.error.info
                  : ""),
            ),
          );
      });

    const apiRollback = (title, user, params) =>
      new Promise((resolve, reject) => {
        api
          .rollback(title, user, params)
          .done(resolve)
          .fail((code, err) =>
            reject(
              code +
                (err && err.error && err.error.info
                  ? ": " + err.error.info
                  : ""),
            ),
          );
      });

    // Checks whether a page currently exists. Used before posting a
    // notification to a talk page: an existing page may already contain
    // earlier discussion, so two blank lines keep the new notice visually
    // separated from it, but a page that does not exist yet should not
    // start with leading blank lines.
    const pageExists = async (title) => {
      try {
        const data = await apiGet({
          action: "query",
          titles: title,
          formatversion: 2,
        });
        const page = data.query && data.query.pages && data.query.pages[0];
        return !!(page && !page.missing);
      } catch (e) {
        // If the check fails, assume the page exists so the existing
        // separator behaviour is kept rather than risking a malformed post.
        return true;
      }
    };

    return {
      api: api,
      apiGet: apiGet,
      apiPost: apiPost,
      apiRollback: apiRollback,
      pageExists: pageExists,
    };
  }

  window.TenguAPI = {
    create: create,
  };
})();
// </nowiki>
