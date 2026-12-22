// Phone settings: wallpaper and banners. They belong to the run, so they are saved with it
// (part 'phone' of the save), never in their own localStorage key.

// id is the file in assets/ai/art. Followers unlock all but the first, once the feed counts them.
export const WALLPAPERS = [
  { id: 'keyart', name: 'City', followers: 0 },
  { id: 'ad-noodles', name: 'Noodle night', followers: 25 },
  { id: 'card-dead-drop-frequency', name: 'Dead air', followers: 100 },
  { id: 'card-harbor-ghost', name: 'Harbor fog', followers: 250 },
  { id: 'card-heights-ransom', name: 'The Heights', followers: 400 },
  { id: 'card-eastside-dawn', name: 'First light', followers: 600 },
];
export const PRIVACY = 'Everything in this phone stays in your save on this device. There is no account and no network. Everybody in it is invented.';

export function createPhonePrefs(onChange = () => {}) {
  const prefs = {
    wall: 'keyart', banners: true,
    set(changes) { Object.assign(prefs, changes); onChange(); },
    serialize: () => ({ v: 1, wall: prefs.wall, banners: prefs.banners }),
    // Never throws: a broken or missing part is a clean phone.
    restore(data) {
      prefs.wall = WALLPAPERS.some(w => w.id === data?.wall) ? data.wall : 'keyart';
      prefs.banners = data?.banners !== false;
    },
  };
  return prefs;
}

// With no follower count yet (no feed), nothing is locked: a lock nobody can open is a dead end.
export const unlocked = (wallpaper, followers) => followers === undefined || followers >= wallpaper.followers;

export function settingsPhone(root, { prefs, followers = () => undefined, onChange = () => {}, pauseMenu = null }) {
  const make = (tag, text = '', className = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };
  const bar = make('header', '', 'phone-bar');
  bar.append(make('h3', 'Settings'));
  const walls = make('div', '', 'phone-walls');
  walls.setAttribute('role', 'group');
  walls.setAttribute('aria-label', 'Wallpaper');
  const thumbs = WALLPAPERS.map(wallpaper => {
    const thumb = make('button', '', 'phone-thumb');
    thumb.type = 'button';
    thumb.append(make('span', wallpaper.name));
    thumb.onclick = () => {
      if (!unlocked(wallpaper, followers())) return;
      prefs.set({ wall: wallpaper.id });
      onChange();
      render();
    };
    walls.append(thumb);
    return thumb;
  });
  const banners = make('button', '', 'phone-switch');
  banners.type = 'button';
  banners.setAttribute('role', 'switch');
  banners.append(make('span', 'Show banners'), make('i'));
  banners.onclick = () => { prefs.set({ banners: !prefs.banners }); onChange(); render(); };
  const body = make('div', '', 'phone-settings');
  body.append(make('h4', 'Wallpaper'), walls, banners);
  if (pauseMenu) {
    const graphics = make('button', 'Graphics and sound', 'phone-wide');
    graphics.type = 'button';
    graphics.onclick = pauseMenu;
    body.append(graphics);
  }
  body.append(make('p', PRIVACY, 'phone-privacy'));
  root.replaceChildren(bar, body);

  function render() {
    const count = followers();
    WALLPAPERS.forEach((wallpaper, i) => {
      const open = unlocked(wallpaper, count), thumb = thumbs[i];
      thumb.dataset.wall = open ? wallpaper.id : '';
      thumb.setAttribute('aria-pressed', String(prefs.wall === wallpaper.id));
      thumb.setAttribute('aria-disabled', String(!open));
      thumb.firstChild.textContent = open ? wallpaper.name : wallpaper.followers + ' followers';
    });
    banners.setAttribute('aria-checked', String(prefs.banners));
  }
  return { render };
}
