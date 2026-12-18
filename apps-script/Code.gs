/**
 * EduERP Release API
 * Connects the feature-rating page and the management dashboard (both hosted on GitLab)
 * to the EduERP Development Master Tracker.
 *
 *   GET  ?action=features   -> live releases and their rateable features (for the rating page)
 *   GET  ?action=dashboard  -> release, module and rating summary (for the management dashboard)
 *   POST {rater, ratings[]} -> saves team ratings to the "Feature Ratings" tab
 *
 * Setup (once):
 *   1. Go to script.google.com > New project, signed in as the owner of the tracker sheet.
 *   2. Paste this file into Code.gs and save.
 *   3. Project Settings > Script properties > add TEAM_CODE with a short code you give staff
 *      (for example the code you announce in the release email). Leave it out to allow anyone with the link.
 *   4. Deploy > New deployment > type "Web app" > Execute as: Me > Who has access: Anyone > Deploy.
 *   5. Copy the Web app URL (ends in /exec) and paste it into API_URL at the top of both HTML pages.
 *   After editing this script later: Deploy > Manage deployments > Edit > Version: New version.
 *
 * Personal data: names and employee IDs are stored only in the sheet. The dashboard response
 * never includes them.
 */

const SHEET_ID = '1gjUvtGiLYcf255jadrqgqkc6gLJaxzqymX_nsvFuRF0';
const TZ = 'Asia/Kolkata';
const RATEABLE_TYPES = ['New', 'Improved', 'Fixed'];

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'features';
  try {
    if (action === 'features') return json_(getFeatures_());
    if (action === 'dashboard') return json_(getDashboard_());
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const d = JSON.parse(e.postData.contents || '{}');
    const teamCode = PropertiesService.getScriptProperties().getProperty('TEAM_CODE') || '';
    if (teamCode && String(d.teamCode || '').trim() !== teamCode) {
      return json_({ ok: false, error: 'The team code is not correct.' });
    }
    const r = d.rater || {};
    const name = clean_(r.name, 80), empId = clean_(r.employeeId, 30).toUpperCase();
    const role = clean_(r.role, 60), centre = clean_(r.centre, 80);
    if (!name || !empId || !role) return json_({ ok: false, error: 'Name, employee ID and role are required.' });
    const ratings = Array.isArray(d.ratings) ? d.ratings.slice(0, 60) : [];
    if (!ratings.length) return json_({ ok: false, error: 'No ratings were sent.' });

    const ss = SpreadsheetApp.openById(SHEET_ID);
    const items = indexBy_(readTab_(ss, 'Release Items'), 'Item ID');

    lock.waitLock(15000);
    const sh = ss.getSheetByName('Feature Ratings');
    const last = sh.getLastRow();
    const existing = last > 1 ? sh.getRange(2, 1, last - 1, 14).getValues() : [];
    const rowOf = {}; // "EMPID|ITEM" -> sheet row
    existing.forEach((row, i) => { if (row[2]) rowOf[String(row[6]).toUpperCase() + '|' + row[2]] = i + 2; });

    let saved = 0, updated = 0;
    const now = new Date();
    ratings.forEach(x => {
      const item = items[String(x.itemId || '')];
      if (!item || item['Status'] !== 'Live' || RATEABLE_TYPES.indexOf(item['Type']) < 0) return;
      const u = star_(x.usefulness), ez = star_(x.ease), st = star_(x.stability);
      if (!u || !ez || !st) return;
      const overall = Math.round(((u + ez + st) / 3) * 100) / 100;
      const row = [now, item['Version'], item['Item ID'], item['Feature / change'], item['Module ID'],
        name, empId, role, centre, u, ez, st, overall, clean_(x.comment, 500)];
      const key = empId + '|' + item['Item ID'];
      if (rowOf[key]) { sh.getRange(rowOf[key], 1, 1, 14).setValues([row]); updated++; }
      else { sh.appendRow(row); rowOf[key] = sh.getLastRow(); saved++; }
    });
    if (!saved && !updated) return json_({ ok: false, error: 'None of the ratings could be saved. Please rate all three areas for each feature.' });
    return json_({ ok: true, saved: saved, updated: updated });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* ---------- read models ---------- */

function getFeatures_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const rel = readTab_(ss, 'Releases').filter(r => r['Version'] && r['Status'] === 'Live');
  const live = {}; rel.forEach(r => live[r['Version']] = true);
  const items = readTab_(ss, 'Release Items').filter(i =>
    live[i['Version']] && i['Status'] === 'Live' && RATEABLE_TYPES.indexOf(i['Type']) >= 0);
  return {
    ok: true,
    releases: rel.reverse().map(r => ({ version: r['Version'], headline: r['Headline'], date: day_(r['Actual release']) })),
    items: items.map(i => ({ id: i['Item ID'], version: i['Version'], moduleId: i['Module ID'], module: i['Module'],
      type: i['Type'], feature: i['Feature / change'], what: i['What it does (for users)'], roles: i['Roles affected'] }))
  };
}

function getDashboard_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const rel = readTab_(ss, 'Releases').filter(r => r['Version']);
  const items = readTab_(ss, 'Release Items').filter(i => i['Item ID']);
  const ratings = readTab_(ss, 'Feature Ratings').filter(x => x['Item ID']);

  const releases = rel.map(r => ({
    version: r['Version'], type: r['Release type'], sprint: r['Sprint'], sprintStart: day_(r['Sprint start']),
    codeFreeze: day_(r['Code freeze']), planned: day_(r['Planned release']), actual: day_(r['Actual release']),
    environment: r['Environment'], status: r['Status'], headline: r['Headline'],
    features: num_(r['Features shipped']), fixes: num_(r['Fixes']), openIssues: num_(r['Open known issues']),
    gates: { dev: r['Dev complete'] === true, qa: r['QA passed'] === true, uat: r['UAT signed off'] === true,
      approvedBy: r['Approved by'] || '', notes: r['Release notes sent'] === true, training: r['Training ready'] === true },
    avgRating: num_(r['Avg team rating']), ratings: num_(r['Ratings received']), delay: num_(r['Delay (days)'])
  }));

  const modules = {};
  items.forEach(i => {
    const m = modules[i['Module ID']] = modules[i['Module ID']] || { id: i['Module ID'], name: i['Module'], features: 0, fixes: 0, openIssues: 0, latest: '' };
    if (i['Type'] === 'New' || i['Type'] === 'Improved') m.features++;
    if (i['Type'] === 'Fixed') m.fixes++;
    if (i['Status'] === 'Open issue') m.openIssues++;
    m.latest = i['Version'];
  });

  const byFeature = {}, byRole = {};
  let sum = 0;
  ratings.forEach(x => {
    const o = num_(x['Overall (1-5)']) || 0; sum += o;
    const f = byFeature[x['Item ID']] = byFeature[x['Item ID']] || { id: x['Item ID'], feature: x['Feature'], version: x['Version'], module: x['Module'], n: 0, total: 0 };
    f.n++; f.total += o;
    const ro = byRole[x['Role']] = byRole[x['Role']] || { role: x['Role'], n: 0, o: 0, u: 0, e: 0, s: 0 };
    ro.n++; ro.o += o; ro.u += num_(x['Usefulness (1-5)']) || 0; ro.e += num_(x['Ease of use (1-5)']) || 0; ro.s += num_(x['Stability (1-5)']) || 0;
  });
  const r2 = v => Math.round(v * 100) / 100;

  return {
    ok: true,
    generatedAt: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'),
    releases: releases,
    modules: Object.keys(modules).map(k => modules[k]),
    openIssues: items.filter(i => i['Status'] === 'Open issue').map(i => ({ id: i['Item ID'], version: i['Version'], module: i['Module ID'], feature: i['Feature / change'] })),
    ratings: {
      count: ratings.length,
      average: ratings.length ? r2(sum / ratings.length) : null,
      byFeature: Object.keys(byFeature).map(k => { const f = byFeature[k]; return { id: f.id, feature: f.feature, version: f.version, module: f.module, n: f.n, avg: r2(f.total / f.n) }; }),
      byRole: Object.keys(byRole).map(k => { const o = byRole[k]; return { role: o.role, n: o.n, overall: r2(o.o / o.n), usefulness: r2(o.u / o.n), ease: r2(o.e / o.n), stability: r2(o.s / o.n) }; }),
      comments: ratings.filter(x => x['Comment']).slice(-25).reverse().map(x => ({ date: day_(x['Submitted at']), feature: x['Feature'], role: x['Role'], overall: num_(x['Overall (1-5)']), comment: x['Comment'] }))
    }
  };
}

/* ---------- helpers ---------- */

function readTab_(ss, name) {
  const values = ss.getSheetByName(name).getDataRange().getValues();
  const head = values.shift().map(h => String(h).trim());
  return values.map(row => { const o = {}; head.forEach((h, i) => o[h] = row[i]); return o; });
}
function indexBy_(rows, key) { const o = {}; rows.forEach(r => { if (r[key]) o[r[key]] = r; }); return o; }
function day_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : (v ? String(v) : ''); }
function num_(v) { return (typeof v === 'number' && !isNaN(v)) ? v : null; }
function star_(v) { const n = Number(v); return (n >= 1 && n <= 5 && Math.round(n) === n) ? n : 0; }
function clean_(v, max) { return String(v == null ? '' : v).replace(/^[=+\-@]+/, '').trim().slice(0, max); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
