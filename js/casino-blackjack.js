// The blackjack table: half-round, padded rail, printed felt, tray and shoe, with cards that are
// dealt from the shoe and turned over in place.
import * as THREE from './three.module.js';
import { blackjackTexture, CARD_SLOTS, cardSheet } from './casino-art.js';
import { chipGeometry, createChips } from './casino-chips.js';
import { createTimeline, easeInOut, easeOut, place } from './casino-kit.js';

const CENTRE = {x: -2.7, z: -1.2}, RADIUS = 1.3, TOP = .92;
const SPOTS = [-64, -32, 0, 32, 64].map(a => [Math.sin(a * Math.PI / 180) * RADIUS * .82, Math.cos(a * Math.PI / 180) * RADIUS * .82]);
const CARD = {w: .15, h: .21}, POOL = CARD_SLOTS.columns * CARD_SLOTS.rows - 1;
const SHOE = {x: CENTRE.x + .92, y: TOP + .12, z: CENTRE.z + .2};
const BET = {x: CENTRE.x, z: CENTRE.z + SPOTS[2][1]};

export function createBlackjack({kit, room, solid, stool, chips, q, low, colors: {GOLD, BRASS, WALNUT, LEATHER}}) {
  const {x, z} = CENTRE;
  // Felt: a half disc lying flat, printed from its bounding box.
  const shape = new THREE.Shape();
  shape.moveTo(-RADIUS, 0);
  shape.absarc(0, 0, RADIUS, Math.PI, Math.PI * 2, false);
  shape.closePath();
  const top = new THREE.ShapeGeometry(shape, low ? 24 : 40), {uv, position} = top.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / RADIUS / 2 + .5, 1 + position.getY(i) / RADIUS);
  const felt = new THREE.Mesh(place(top, {x, y: TOP, z, rx: -Math.PI / 2}), new THREE.MeshStandardMaterial({map: blackjackTexture(q, RADIUS, SPOTS), color: 0xb4b0a8, roughness: .95}));
  felt.name = 'casino-blackjack-felt';
  room.add(felt);

  const arc = low ? 28 : 48;
  kit.add('soft', new THREE.TorusGeometry(RADIUS + .06, .078, 10, arc, Math.PI), {x, y: TOP + .015, z, rx: Math.PI / 2}, LEATHER);
  for (const side of [-1, 1]) kit.add('soft', new THREE.SphereGeometry(.078, 10, 8), {x: x + side * (RADIUS + .06), y: TOP + .015, z}, LEATHER);
  kit.add('metal', new THREE.TorusGeometry(RADIUS + .0, .012, 6, arc, Math.PI), {x, y: TOP + .008, z, rx: Math.PI / 2}, GOLD);
  kit.add('metal', new THREE.TorusGeometry(RADIUS + .085, .014, 6, arc, Math.PI), {x, y: TOP - .075, z, rx: Math.PI / 2}, GOLD);
  // Apron and pedestal.
  kit.add('gloss', new THREE.CylinderGeometry(RADIUS + .06, RADIUS - .16, .24, arc, 1, true, -Math.PI / 2, Math.PI), {x, y: TOP - .2, z}, WALNUT);
  kit.add('metal', new THREE.TorusGeometry(RADIUS - .15, .012, 6, arc, Math.PI), {x, y: TOP - .32, z, rx: Math.PI / 2}, BRASS);
  kit.box('gloss', x, TOP - .12, z - .03, RADIUS * 2 + .1, .26, .08, WALNUT);
  kit.box('metal', x, TOP + .012, z - .035, RADIUS * 2 + .16, .03, .1, GOLD);
  const under = new THREE.CircleGeometry(RADIUS - .15, arc, 0, Math.PI);
  kit.add('gloss', under, {x, y: TOP - .32, z, rx: Math.PI / 2}, 0x180a08);
  for (const dx of [-.5, .5]) {
    kit.turn('gloss', x + dx, 0, z + .42, [[0, 0], [.27, 0], [.27, .05], [.13, .1], [.085, .2], [.075, .4], [.13, .56], [.2, .62]], WALNUT, 20);
    kit.add('metal', new THREE.TorusGeometry(.268, .012, 6, 24), {x: x + dx, y: .05, z: z + .42, rx: Math.PI / 2}, GOLD);
    kit.add('metal', new THREE.TorusGeometry(.079, .012, 6, 16), {x: x + dx, y: .34, z: z + .42, rx: Math.PI / 2}, GOLD);
  }
  // Dealer's tray, filled with racks of chips lying on their edge.
  kit.box('gloss', x, TOP + .012, z + .115, .74, .03, .19, 0x120a0d);
  for (const dz of [.02, .21]) kit.box('metal', x, TOP + .026, z + dz, .76, .02, .012, GOLD);
  for (let row = 0; row < 8; row++) {
    const count = low ? 5 : 9, size = .9;
    for (let i = 0; i < count; i++) kit.add('chips', chipGeometry(row % 4, size), {x: x - .315 + row * .09, y: TOP + .036, z: z + .045 + i * (.145 / count), rx: Math.PI / 2, ry: i});
  }
  for (let row = 0; row < 7; row++) kit.box('metal', x - .27 + row * .09, TOP + .036, z + .115, .006, .03, .17, BRASS);
  // Shoe and discard holder.
  const wedge = new THREE.Shape([[0, 0], [.34, 0], [.34, .19], [.1, .19], [0, .045]].map(([a, b]) => new THREE.Vector2(a, b)));
  kit.add('gloss', place(new THREE.ExtrudeGeometry(wedge, {depth: .2, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 1}), {z: -.1}), {x: SHOE.x - .12, y: TOP + .008, z: SHOE.z, ry: .5}, 0x16090f);
  kit.box('metal', SHOE.x - .05, TOP + .012, SHOE.z - .03, .25, .012, .25, GOLD, {ry: .5});
  kit.box('soft', SHOE.x - .115, TOP + .06, SHOE.z + .003, .012, .05, .15, 0xfff4e0, {ry: .5, rz: -.6});
  kit.box('gloss', x - .92, TOP + .05, z + .16, .19, .1, .25, 0x16090f, {ry: -.4});
  kit.box('metal', x - .92, TOP + .102, z + .16, .16, .012, .22, 0x8c1a34, {ry: -.4});
  // Stools leave the middle place free for the player.
  for (const a of [-66, -36, 36, 66]) {
    const t = a * Math.PI / 180;
    stool(x + Math.sin(t) * 1.72, z + Math.cos(t) * 1.72, t);
  }
  for (const [dx, dz, w, d] of [[0, .3, 2.8, .75], [0, .8, 2.3, .4], [0, 1.12, 1.4, .4]]) solid(x + dx, z + dz, w, d);

  // Cards: a front and a back per mesh, all from one sheet.
  const sheet = cardSheet(low ? .75 : 1);
  const ink = new THREE.MeshBasicMaterial({map: sheet.texture, alphaTest: .5, color: 0xe9e4da});
  const {columns, rows} = CARD_SLOTS;
  const cards = Array.from({length: POOL}, (_, i) => {
    const point = [], coords = [];
    const face = (slot, up) => {
      const u0 = (slot % columns) / columns, v1 = 1 - Math.floor(slot / columns) / rows, u1 = u0 + 1 / columns, v0 = v1 - 1 / rows;
      const w = CARD.w / 2, h = CARD.h / 2, y = up ? .0012 : -.0012;
      const corners = up ? [[-w, h, u0, v0], [w, h, u1, v0], [w, -h, u1, v1], [-w, -h, u0, v1]] : [[w, h, u0, v0], [-w, h, u1, v0], [-w, -h, u1, v1], [w, -h, u0, v1]];
      for (const c of [0, 1, 2, 0, 2, 3]) { const [px, pz, u, v] = corners[c]; point.push(px, y, pz); coords.push(u, v); }
    };
    face(i + 1, true);
    face(0, false);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(point, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
    const mesh = new THREE.Mesh(geometry, ink);
    mesh.name = 'casino-card';
    mesh.visible = false;
    mesh.rotation.order = 'YXZ';
    room.add(mesh);
    return mesh;
  });
  const stack = createChips(room, chips, 'blackjack');

  const timeline = createTimeline();
  let table = {cards: [], dealer: [], hole: false, bet: 0};   // what is lying on the felt now
  let used = 0, laid = [];                                    // laid: {mesh, card, who, index, up}
  const lay = (who, index, count) => {
    const spread = Math.min(.105, .62 / Math.max(1, count - 1));
    return {x: CENTRE.x + (index - (count - 1) / 2) * spread, y: TOP + .006 + index * .0028, z: CENTRE.z + (who === 'dealer' ? .36 : .865) + index * .004};
  };
  function rest(entry, count) {
    const at = lay(entry.who, entry.index, count);
    entry.mesh.position.set(at.x, at.y, at.z);
    entry.mesh.rotation.set(0, 0, entry.up ? 0 : Math.PI);
    entry.mesh.visible = true;
  }
  function take(who, card, up) {
    const mesh = cards[used++];
    sheet.face(used, card);
    const entry = {mesh, card, who, index: laid.filter(other => other.who === who).length, up};
    laid.push(entry);
    return entry;
  }
  const row = who => laid.filter(entry => entry.who === who);
  function money(pay = 0, u = 1) {
    stack.begin();
    if (table.bet) stack.pile(table.bet, BET.x, TOP, BET.z);
    if (pay) stack.pile(pay, BET.x + .1, TOP, BET.z - (1 - u) * .85);
    stack.end();
  }
  function clear() {
    timeline.clear();
    for (const mesh of cards) mesh.visible = false;
    laid = [];
    used = 0;
    table = {cards: [], dealer: [], hole: false, bet: 0};
    money();
  }
  // One card flies from the shoe to its place; the row slides together to make room.
  function deal(at, entry, count, sound) {
    const from = row(entry.who).slice(0, entry.index), to = lay(entry.who, entry.index, count), span = .34;
    timeline.at(at, () => sound('card'));
    timeline.tween(at, span, u => {
      const e = easeOut(u), {mesh} = entry;
      mesh.visible = true;
      mesh.position.set(SHOE.x + (to.x - SHOE.x) * e, SHOE.y + (to.y - SHOE.y) * e + Math.sin(u * Math.PI) * .09, SHOE.z + (to.z - SHOE.z) * e);
      mesh.rotation.set(0, (1 - e) * 1.4, entry.up ? Math.PI * (1 - easeInOut(Math.min(1, u * 1.25))) : Math.PI);
      for (const other of from) {
        const slot = lay(entry.who, other.index, count);
        other.mesh.position.x += (slot.x - other.mesh.position.x) * (u === 1 ? 1 : .2);
      }
    });
    return at + span;
  }
  function flip(at, entry, sound) {
    timeline.at(at, () => sound('card'));
    timeline.tween(at, .42, u => {
      const e = easeInOut(u), base = lay(entry.who, entry.index, 2);
      entry.mesh.position.y = base.y + Math.sin(e * Math.PI) * .12;
      entry.mesh.rotation.z = Math.PI * (1 - e);
      if (u === 1) entry.up = true;
    });
    return at + .42;
  }

  return {
    timeline,
    focus({portrait, short}) {
      const reach = portrait ? .47 : short ? .56 : .74;
      return {yaw: 0, pitch: short ? -1.2 : -1.02, points: [[x - reach, TOP, z + .2], [x + reach, TOP, z + .2], [x - reach, TOP, BET.z + .09], [x + reach, TOP, BET.z + .09]]};
    },
    clear,
    // Lay a hand down without any motion: a restored round, or the end of one.
    show(hand, open = false) {
      clear();
      table = {cards: [...hand.cards], dealer: [...hand.dealer], hole: !open, bet: hand.bet};
      hand.cards.forEach(card => take('player', card, true));
      hand.dealer.forEach((card, i) => take('dealer', card, open || i !== 1));
      for (const entry of laid) rest(entry, row(entry.who).length);
      money();
    },
    // The cards that are face up right now, read from the meshes.
    visible: () => ({
      cards: row('player').filter(entry => entry.mesh.visible).map(entry => entry.card),
      dealer: row('dealer').filter(entry => entry.mesh.visible && entry.up && Math.abs(entry.mesh.rotation.z) < .1).map(entry => entry.card),
    }),
    // Move from what is on the felt to `hand`. `open` turns the hole card and draws the rest.
    play({hand, open, payout, sound}, onDone) {
      // Anything but an open hand that grew is a new deal.
      const fresh = !table.hole || !hand.cards.slice(0, table.cards.length).every((card, i) => card === table.cards[i]);
      if (fresh) clear();
      timeline.start(onDone);
      let at = .05;
      if (fresh) {
        table.bet = hand.bet;
        timeline.at(0, () => { sound('chip'); money(); });
        const first = [take('player', hand.cards[0], true), take('dealer', hand.dealer[0], true), take('player', hand.cards[1], true), take('dealer', hand.dealer[1], false)];
        first.forEach((entry, i) => deal(.12 + i * .24, entry, i < 2 ? 1 : 2, sound));
        at = 1.25;
        table.cards = hand.cards.slice(0, 2);
        table.dealer = hand.dealer.slice(0, 2);
        table.hole = true;
      }
      for (const card of hand.cards.slice(table.cards.length)) at = deal(at, take('player', card, true), row('player').length, sound) + .12;
      if (open) {
        const hole = row('dealer')[1];
        if (table.hole) at = flip(at + .1, hole, sound) + .15;
        hand.dealer.slice(table.dealer.length).forEach(card => {
          const entry = take('dealer', card, true);
          at = deal(at, entry, entry.index + 1, sound) + .2;
        });
        if (payout) {
          timeline.at(at, () => sound(payout > hand.bet ? 'win' : 'chip'));
          if (payout > hand.bet) timeline.tween(at, .5, u => money(payout - hand.bet, easeOut(u)));
        } else timeline.tween(at, .35, u => { table.bet = u === 1 ? 0 : hand.bet; money(); });
      }
      table = {cards: [...hand.cards], dealer: [...hand.dealer], hole: !open, bet: table.bet};
      timeline.at(at, () => { for (const entry of laid) { if (open) entry.up = true; rest(entry, row(entry.who).length); } });
    },
    update: dt => timeline.update(dt),
    settle() { timeline.finish(); },
  };
}
