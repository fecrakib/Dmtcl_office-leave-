/**
 * Run ONCE from the Apps Script editor (choose applyAdminRoles, press Run) after you edited INITIAL_ADMIN_NAMES in Config.gs.
 * - Everyone named in INITIAL_ADMIN_NAMES (and PERMANENT_ADMIN_NAMES) becomes Admin: they can approve leave and see everybody's history.
 * - Everyone else becomes a normal user: they can apply for leave and see only their own history.
 * Read the log (View > Logs / Execution log) to see who is Admin now.
 */
function applyAdminRoles() {
  withLock_(function () {
    const admins = INITIAL_ADMIN_NAMES.concat(PERMANENT_ADMIN_NAMES);
    const norm = function (s) { return String(s || '').toLowerCase().replace(/[\s.]+/g, ''); };
    const wanted = admins.map(norm);
    const seen = {};
    readAll_('Users').forEach(function (u) {
      const shouldBeAdmin = wanted.indexOf(norm(u.Name)) >= 0;
      const role = shouldBeAdmin ? 'Admin' : 'User';
      if (shouldBeAdmin) seen[norm(u.Name)] = true;
      if (u.Role !== role) { u.Role = role; u.UpdatedAt = nowStr_(); saveObj_('Users', u); Logger.log((shouldBeAdmin ? 'Now Admin: ' : 'Now User: ') + u.Name); }
    });
    admins.forEach(function (n) { if (!seen[norm(n)]) Logger.log('WARNING: no staff member found with the name "' + n + '". Check the spelling in the Users sheet.'); });
    Logger.log('Done. Admins: ' + readAll_('Users').filter(function (u) { return u.Role === 'Admin'; }).map(function (u) { return u.Name; }).join(', '));
  });
}
