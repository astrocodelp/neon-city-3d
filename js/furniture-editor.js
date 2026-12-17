import { roomPreview } from './room-preview.js';
import { APARTMENTS } from './apartments.js';
import { CATALOG, furnitureFootprint, initialFurniturePose, placementError, snapFurniture } from './furniture-layout.js';

export function furnitureEditor(root, {pieces, manage, onChange, onBack, announce, loadRoom, finishes}) {
  const get = name => root.querySelector('#phone-' + name);
  const canvas = get('floorplan');
  const ctx = canvas.getContext('2d');
  const stock = get('catalog');
  const inventory = get('pieces');
  const controls = get('placement');
  const east = get('place-x');
  const south = get('place-z');
  const angle = get('angle');
  const warning = get('layout-hint');
  const roomView = get('room-view');
  const previewNote = get('preview-note');
  const view3d = get('view-3d');
  const viewPlan = get('view-plan');
  const saveButton = get('place-item');
  let file, layout, turn = 0, viewing = '3d', catalogPreview = null;
  const preview = roomPreview(get('room-preview'), {
    loadRoom, move,
    ready() { previewNote.hidden = true; },
    unavailable(message) { previewNote.textContent = message; previewNote.hidden = false; },
  });
  const scale = 30;
  const center = [canvas.width / 2, canvas.height / 2];
  const xy = (x, z) => [center[0] + x * scale, center[1] + z * scale];
  const selected = () => pieces(file).find(piece => piece.id === Number(inventory.value));
  const draftPiece = () => catalogPreview ?? selected();
  const pose = () => ({x: east.valueAsNumber, z: south.valueAsNumber, turn});

  for (const [key, item] of Object.entries(CATALOG)) stock.add(new Option(item.name + ' · $' + item.price, key));

  function rectangle(left, right, back, front, fill, stroke) {
    const [x, y] = xy(left, back);
    const width = (right - left) * scale, height = (front - back) * scale;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, width, height);
    if (stroke) { ctx.strokeStyle = stroke; ctx.strokeRect(x, y, width, height); }
  }

  function drawPiece(piece, position, tint) {
    const box = furnitureFootprint(piece.type, position);
    rectangle(box.minX, box.maxX, box.minZ, box.maxZ, tint, '#e4efff');
    const [x, y] = xy(position.x, position.z);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(position.turn * Math.PI / 2);
    ctx.fillStyle = '#0d1723';
    ctx.fillRect(-2, -Math.min(CATALOG[piece.type].depth * scale / 2, 10), 4, 8);
    ctx.restore();
    ctx.fillStyle = '#0d1723';
    ctx.fillText(CATALOG[piece.type].name[0], x, y + 4);
  }

  function move(x, z) {
    if (!draftPiece()) return;
    east.value = snapFurniture(x);
    south.value = snapFurniture(z);
    draw();
  }

  function draw() {
    const {width, depth, zones, voids = [], fixtures} = layout;
    ctx.fillStyle = '#0d1723';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    rectangle(-width, width, -depth, depth, '#26364b', '#97afcc');
    for (const zone of zones) rectangle(...zone, '#244957', '#6298a6');
    for (const zone of voids) rectangle(...zone, '#0d1723');
    ctx.fillStyle = '#bdcce0';
    ctx.font = '11px system-ui';
    ctx.textAlign = 'center';
    for (const [label, x, z, wide, long] of fixtures) {
      rectangle(x - wide / 2, x + wide / 2, z - long / 2, z + long / 2, '#111d2d', '#526783');
      ctx.fillStyle = '#bdcce0';
      ctx.fillText(label, ...xy(x, z + .12));
    }
    const [entryX, entryY] = xy(0, depth - .14);
    ctx.fillText('Entrance', entryX, entryY);
    const piece = draftPiece();
    for (const other of pieces(file)) {
      if (other.pose && other.id !== piece?.id) drawPiece(other, other.pose, '#c9a574');
    }
    if (!piece) {
      warning.textContent = 'Preview or buy a piece to start furnishing this home.';
      preview.sync(pieces(file), null);
      return;
    }
    const position = pose();
    const problem = placementError(layout, pieces(file), piece, position);
    warning.textContent = problem || (catalogPreview ? 'Preview only. Buy this piece to save its placement.' : 'Ready to place.');
    preview.sync(pieces(file), piece, position, !problem);
    angle.textContent = turn * 90 + '°';
    if (Number.isFinite(position.x) && Number.isFinite(position.z)) {
      drawPiece(piece, position, problem ? '#db9e96' : '#87dcce');
    }
  }

  function loadPosition() {
    const item = draftPiece();
    const saved = item?.pose;
    const suggested = saved ?? (item ? initialFurniturePose(layout, pieces(file), item) : null);
    const [left, right, back, front] = layout.zones[0];
    east.value = suggested?.x ?? snapFurniture((left + right) / 2);
    south.value = suggested?.z ?? snapFurniture((back + front) / 2);
    turn = suggested?.turn ?? 0;
    controls.hidden = !draftPiece();
    saveButton.disabled = Boolean(catalogPreview);
    inventory.disabled = Boolean(catalogPreview) || !pieces(file).length;
    get('store-item').disabled = !saved;
    draw();
  }

  function refresh(id) {
    catalogPreview = null;
    const current = id ?? Number(inventory.value);
    const items = pieces(file);
    inventory.replaceChildren(...items.map(item =>
      new Option(CATALOG[item.type].name + ' ' + item.id + (item.pose ? ' · Placed' : ' · Stored'), item.id)));
    inventory.disabled = !items.length;
    if (!items.length) inventory.add(new Option('No furniture yet', ''));
    else if (items.some(item => item.id === current)) inventory.value = String(current);
    loadPosition();
  }

  function run(action, key, position) {
    const draft = action === 'buy' && catalogPreview?.type === key ? pose() : null;
    const result = manage(file, action, key, position);
    announce(result.message);
    if (result.id) {
      refresh(result.id);
      if (draft) {
        turn = draft.turn;
        move(draft.x, draft.z);
      }
      onChange();
    }
  }

  function showView(view) {
    viewing = view;
    const is3d = view === '3d';
    roomView.hidden = !is3d;
    canvas.hidden = is3d;
    view3d.setAttribute('aria-pressed', String(is3d));
    viewPlan.setAttribute('aria-pressed', String(!is3d));
    if (is3d && !preview.open(file, layout, finishes(file))) {
      showView('plan');
      warning.textContent = '3D is unavailable. Use the floor plan to place furniture.';
      return;
    }
    draw();
  }

  view3d.onclick = () => showView('3d');
  viewPlan.onclick = () => showView('plan');
  get('orbit-left').onclick = () => preview.orbit(-Math.PI / 4);
  get('orbit-right').onclick = () => preview.orbit(Math.PI / 4);
  get('preview-item').onclick = () => { catalogPreview = {type: stock.value}; loadPosition(); };
  stock.onchange = () => {
    if (catalogPreview) { catalogPreview = {type: stock.value}; loadPosition(); }
  };
  get('reset-item').onclick = () => { catalogPreview = null; loadPosition(); };
  get('buy-item').onclick = () => run('buy', stock.value);
  inventory.onchange = loadPosition;
  get('rotate-item').onclick = () => { turn = (turn + 1) % 4; draw(); };
  get('place-item').onclick = () => run('place', Number(inventory.value), pose());
  get('store-item').onclick = () => run('store', Number(inventory.value));
  get('layout-close').onclick = () => { preview.close(); onBack(); };
  east.oninput = south.oninput = draw;
  canvas.onclick = event => {
    const bounds = canvas.getBoundingClientRect();
    move(((event.clientX - bounds.left) / bounds.width * canvas.width - center[0]) / scale,
      ((event.clientY - bounds.top) / bounds.height * canvas.height - center[1]) / scale);
  };

  return {
    open(property) {
      file = property.file;
      layout = APARTMENTS[file].layout;
      get('layout-title').textContent = property.name + ' layout';
      root.hidden = false;
      refresh(null);
      showView('3d');
      stock.focus();
    },
    suspend(reset = false) {
      preview.close();
      if (reset && file && !root.hidden) refresh(null);
    },
    resume(reset = false) {
      if (!file || root.hidden) return;
      if (reset) refresh(null);
      showView(viewing);
    },
  };
}
