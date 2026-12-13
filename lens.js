"use strict";

function createLensEffect(container) {
  const drops = [];
  let enabled = true, cursor = 0;
  function emit(intensity) {
    if (!enabled) return;
    const count = Math.min(7, Math.max(1, Math.round(intensity * 4)));
    for (let i = 0; i < count; i++) {
      let drop;
      if (drops.length < 16) {
        const element = document.createElement("span");
        element.className = "lens-drop";
        container.appendChild(element);
        drop = { element, age: 0, life: 0, y: 0, slide: 0 };
        drops.push(drop);
      } else {
        drop = drops[cursor++ % drops.length];
      }
      const size = 8 + Math.random() * (16 + intensity * 8);
      drop.element.style.left = `${5 + Math.random() * 90}%`;
      drop.element.style.top = `${5 + Math.random() * 75}%`;
      drop.element.style.width = `${size}px`;
      drop.element.style.height = `${size * (.8 + Math.random() * .5)}px`;
      drop.element.hidden = false;
      drop.age = 0;
      drop.life = 1.8 + Math.random() * 2.4;
      drop.y = 0;
      drop.slide = Math.random() * 8;
    }
  }
  function update(dt) {
    if (!enabled || dt <= 0) return;
    for (const drop of drops) {
      if (drop.element.hidden) continue;
      drop.age += dt;
      if (drop.age >= drop.life) {
        drop.element.hidden = true;
        continue;
      }
      drop.y += drop.slide * dt;
      drop.element.style.transform = `translateY(${drop.y}px)`;
      drop.element.style.opacity = String(Math.min(.7, (drop.life - drop.age) * .5));
    }
  }
  function setEnabled(value) {
    enabled = value;
    container.hidden = !value;
    if (!value) {
      for (const drop of drops) drop.element.hidden = true;
    }
  }
  return { emit, update, setEnabled };
}
