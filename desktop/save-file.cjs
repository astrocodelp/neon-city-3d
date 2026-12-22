// The one save file Steam Cloud can sync. The page sends the same JSON it keeps in localStorage;
// it is written to a temporary file and renamed, so a kill or power loss leaves a whole file.
// The previous good save stays next to it as .bak.
const fs = require('node:fs');
const path = require('node:path');

const SAVE_LIMIT = 1024 * 1024;
const SAVE_NAME = 'neon-city-save-v1.json';

const savePath = userData => path.join(userData, 'saves', SAVE_NAME);

function validSave(text) {
  if (typeof text !== 'string' || !text || Buffer.byteLength(text) > SAVE_LIMIT) return false;
  try {
    const data = JSON.parse(text);
    return Boolean(data) && typeof data === 'object' && !Array.isArray(data);
  } catch { return false; }
}

function readOne(file) {
  try {
    if (fs.statSync(file).size > SAVE_LIMIT) return null;
    const text = fs.readFileSync(file, 'utf8');
    return validSave(text) ? text : null;
  } catch { return null; }
}

// The main file, or the backup when the main file is missing or corrupt.
const readSave = file => readOne(file) ?? readOne(file + '.bak');

function replaceFile(file, text) {
  const temp = file + '.tmp';
  const handle = fs.openSync(temp, 'w');
  try {
    fs.writeFileSync(handle, text);
    fs.fsyncSync(handle);
  } finally { fs.closeSync(handle); }
  fs.renameSync(temp, file);
}

function writeSave(file, text) {
  if (!validSave(text)) return false;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Only a good file replaces the backup: a corrupt main file must not destroy it.
    const previous = readOne(file);
    if (previous !== null && previous !== text) replaceFile(file + '.bak', previous);
    replaceFile(file, text);
    return true;
  } catch { return false; }
}

module.exports = { SAVE_LIMIT, SAVE_NAME, savePath, validSave, readSave, writeSave };
