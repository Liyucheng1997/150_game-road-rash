// 触屏虚拟按键：左侧转向，右侧油门/刹车/攻击/踢/氮气

export function setupTouch(root, input, onPause) {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  root.innerHTML = `
    <div class="tc-left">
      <button data-k="left">◀</button><button data-k="right">▶</button>
    </div>
    <div class="tc-right">
      <button data-k="attack" class="atk">拳</button><button data-k="kick" class="kick">踢</button>
      <button data-k="rage" class="rage">怒</button><button data-k="nitro" class="nitro">氮</button>
      <button data-k="down" class="brake">刹</button><button data-k="up" class="gas">油</button>
    </div>
    <button class="tc-pause" data-pause>❚❚</button>`;
  root.classList.toggle('enabled', isTouch);
  for (const b of root.querySelectorAll('[data-k]')) {
    const k = b.dataset.k;
    const set = (v) => (e) => {
      e.preventDefault();
      input.touch[k] = v;
      b.classList.toggle('on', v);
    };
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true)(e); });
    b.addEventListener('pointerup', set(false));
    b.addEventListener('pointercancel', set(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  root.querySelector('[data-pause]').addEventListener('click', onPause);
  return isTouch;
}
