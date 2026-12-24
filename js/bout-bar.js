// The bar of a bout at The Pit, inside the venue panel: the bright part is where a strike counts.
export function createBoutBar(panel, before) {
  const doc = panel.ownerDocument, part = style => { const e = doc.createElement('div'); e.style.cssText = 'position:absolute;top:0;bottom:0;' + style; return e; };
  const bar = doc.createElement('div'), band = part('background:#ffe156;'), marker = part('width:6px;margin-left:-3px;background:#fff;box-shadow:0 0 6px #fff;');
  bar.id = 'bout';
  bar.hidden = true;
  bar.setAttribute('role', 'img');
  bar.style.cssText = 'position:relative;height:22px;min-width:240px;margin:6px;border-radius:6px;overflow:hidden;background:#3a1420;';
  bar.append(band, marker);
  panel.insertBefore(bar, before);
  /** view: createServices().view(now), or null for no bout. */
  return function paint(view) {
    if (bar.hidden !== !view) { bar.hidden = !view; bar.style.display = view ? '' : 'none'; }
    if (!view) return;
    band.style.left = view.from * 100 + '%';
    band.style.width = (view.to - view.from) * 100 + '%';
    marker.style.left = view.at * 100 + '%';
    const said = `Round ${view.round}, ${view.hits} hits`;
    if (bar.getAttribute('aria-label') !== said) bar.setAttribute('aria-label', said);
  };
}
