function createMinimap(scroller, panel) {
  const canvas = panel.querySelector('canvas');
  const context = canvas.getContext('2d');
  const sizeButton = panel.querySelector('#overview-size');
  let graph;
  let geometry;
  let frame = 0;
  let dirty = true;
  let drag;

  function paint() {
    frame = 0;
    if (!graph || !panel.open) return;
    if (dirty) {
      const rect = scroller.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      const sx = (canvas.width - 8 * ratio) / scroller.scrollWidth;
      const sy = (canvas.height - 8 * ratio) / scroller.scrollHeight;
      const scale = Math.min(sx, sy);
      const x = (canvas.width - scroller.scrollWidth * scale) / 2;
      const y = (canvas.height - scroller.scrollHeight * scale) / 2;
      const cards = Array.from(graph.querySelectorAll('section'), card => {
        const bounds = card.getBoundingClientRect();
        return {
          x: bounds.left - rect.left + scroller.scrollLeft - scroller.clientLeft,
          y: bounds.top - rect.top + scroller.scrollTop - scroller.clientTop,
          width: bounds.width,
          height: bounds.height,
          answer: card.dataset.kind === 'Answer',
        };
      });
      geometry = { scale, x, y, cards };
      dirty = false;
    }

    const { scale, x, y, cards } = geometry;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const card of cards) {
      context.fillStyle = card.answer ? '#aa8b58' : '#63898f';
      context.fillRect(x + card.x * scale, y + card.y * scale, Math.max(1, card.width * scale), Math.max(1, card.height * scale));
    }
    const left = x + scroller.scrollLeft * scale;
    const top = y + scroller.scrollTop * scale;
    const width = scroller.clientWidth * scale;
    const height = scroller.clientHeight * scale;
    context.fillStyle = '#edd08d35';
    context.fillRect(left, top, width, height);
    context.strokeStyle = '#efd08d';
    context.lineWidth = Math.max(1, window.devicePixelRatio || 1);
    context.strokeRect(left, top, Math.max(2, width), Math.max(2, height));
  }

  function schedule(remeasure = false) {
    dirty ||= remeasure;
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function position(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    };
  }

  function move(event) {
    const point = position(event);
    const { scale, x, y } = geometry;
    scroller.scrollTo((point.x - x) / scale - drag.x, (point.y - y) / scale - drag.y);
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !geometry) return;
    const point = position(event);
    const { scale, x, y } = geometry;
    const dx = (point.x - x) / scale - scroller.scrollLeft;
    const dy = (point.y - y) / scale - scroller.scrollTop;
    const inside = dx >= 0 && dx <= scroller.clientWidth && dy >= 0 && dy <= scroller.clientHeight;
    drag = inside ? { x: dx, y: dy } : { x: scroller.clientWidth / 2, y: scroller.clientHeight / 2 };
    canvas.setPointerCapture(event.pointerId);
    move(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag && canvas.hasPointerCapture(event.pointerId)) move(event);
  });
  canvas.addEventListener('lostpointercapture', () => { drag = undefined; });
  canvas.addEventListener('keydown', event => {
    const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!offset) return;
    event.preventDefault();
    scroller.scrollBy(offset[0] * scroller.clientWidth / 3, offset[1] * scroller.clientHeight / 3);
  });

  function setLarge(large) {
    panel.classList.toggle('is-large', large);
    sizeButton.textContent = large ? '返回对话图' : '放大导航';
    sizeButton.setAttribute('aria-pressed', String(large));
    schedule(true);
  }

  sizeButton.addEventListener('click', () => setLarge(!panel.classList.contains('is-large')));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.classList.contains('is-large')) {
      setLarge(false);
      sizeButton.focus();
    }
  });
  panel.addEventListener('toggle', () => {
    if (!panel.open) setLarge(false);
    schedule(true);
  });

  const observer = new ResizeObserver(() => schedule(true));
  observer.observe(scroller);
  observer.observe(canvas);
  scroller.addEventListener('scroll', () => schedule(), { passive: true });
  return {
    show(next) {
      if (graph) observer.unobserve(graph);
      graph = next;
      panel.hidden = false;
      observer.observe(graph);
      schedule(true);
    },
    refresh() { schedule(true); },
  };
}
