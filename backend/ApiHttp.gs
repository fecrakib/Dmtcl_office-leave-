/**
 * Lets the phone app (hosted on GitHub Pages) talk to this same Apps Script project over HTTPS.
 * The app sends one POST with {token, action, payload}; the answer is the same {ok, data} object
 * that the existing web page already gets from apiCall(). All rules (who may see or approve leave) stay on the server.
 *
 * Add this file to your existing Apps Script project, then deploy a NEW VERSION of your existing web app.
 * Your current web app (doGet) keeps working exactly as before.
 */
function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = apiCall(typeof req.token === 'string' ? req.token : '', String(req.action || ''), (req.payload && typeof req.payload === 'object') ? req.payload : {});
  } catch (err) {
    out = { ok: false, error: 'Bad request.' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
