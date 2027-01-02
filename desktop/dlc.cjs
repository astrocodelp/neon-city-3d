// The Keratsini DLC: the real map of Keratsini and Drapetsona with Greek voices. Steam puts its
// depot in <install>/dlc/keratsini/. Kept free of Electron so node can test it.
const fs = require('node:fs');
const path = require('node:path');

const ID = 'keratsini';
const numeric = value => { const text = String(value || '').trim(); return /^\d+$/.test(text) ? text : ''; };

/** The DLC's AppID: the environment first, then what desktop/build.cjs wrote. '' when it has none. */
function dlcAppId({ env = {}, file = '' } = {}) {
  let stored = '';
  try { stored = JSON.parse(fs.readFileSync(file, 'utf8'))[ID]; } catch { /* a build without the DLC */ }
  return numeric(env.STEAM_DLC_APP_ID_KERATSINI) || numeric(stored);
}

const dlcIndex = root => path.join(root, 'dlc', ID, 'index.html');

/**
 * 'ready' (play it), 'store' (it can be bought or installed) or 'none' (say nothing about it).
 * With Steam running, Steam decides; files alone are enough only when there is no Steam to ask.
 */
function dlcState({ root, steam = null, appId = '' }) {
  const here = fs.existsSync(dlcIndex(root));
  if (!steam || !appId) return here ? 'ready' : 'none';
  let owned = false;
  try { owned = steam.apps.isDlcInstalled(Number(appId)) === true; } catch { /* treated as not owned */ }
  return owned && here ? 'ready' : 'store';
}

module.exports = { ID, dlcAppId, dlcIndex, dlcState };
