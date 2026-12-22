// The minimap and the city map are built from layers, so a system adds its own marks
// without editing the two draw functions. Canvas only, no DOM.
//   add({ id, order, where: 'both' | 'mini' | 'city', draw(ctx, T, view) => marks, legend: { label, color } | null })
//   draw(ctx, T, { where, full, w, h })
// T(x, z) -> [px, py]; T.scale is pixels per metre. Adding an id again replaces that layer.
export function createMapLayers() {
  let layers = [], rows = [];
  const failed = new Set();
  return {
    add({ id, order, where = 'both', draw, legend = null }) {
      failed.delete(id); // a replacement may warn once too
      layers = [...layers.filter(l => l.id !== id), { id, order, where, draw, legend }]
        .sort((a, b) => a.order - b.order); // stable: equal orders keep the order they were added
    },
    draw(ctx, T, view) {
      rows = [];
      for (const layer of layers) {
        if (layer.where !== 'both' && layer.where !== view.where) continue;
        ctx.save();
        try {
          if (layer.draw(ctx, T, view) > 0 && layer.legend) rows.push(layer.legend);
        } catch (e) {
          // One broken layer must not blank the map, or flood the console at 15 Hz.
          if (!failed.has(layer.id)) console.warn('map layer failed', layer.id, e);
          failed.add(layer.id);
        } finally { ctx.restore(); }
      }
    },
    legend: () => rows.slice(),
  };
}
