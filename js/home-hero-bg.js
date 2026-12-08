// home-hero-bg.js — cycles the homepage hero background through the intro
// video and a set of photos, crossfading between them (video 12s, each
// photo 4s), looping forever.
(function () {
  const bg = document.querySelector(".home-hero-bg");
  if (!bg) return;

  const items = Array.from(bg.querySelectorAll(".home-hero-bg-media")).map(
    (el) => ({
      el,
      duration: el.tagName === "VIDEO" ? 12000 : 4000,
    })
  );
  if (items.length < 2) return;

  let current = 0;

  // autoplay can be silently blocked depending on browser/load state — make
  // sure the initially-active video actually starts instead of sitting
  // frozen on its first frame until the slideshow first cycles back to it
  if (items[current].el.tagName === "VIDEO") {
    items[current].el.play();
  }

  function show(index) {
    items.forEach((item, i) => item.el.classList.toggle("is-active", i === index));
    const item = items[index];
    if (item.el.tagName === "VIDEO") {
      item.el.currentTime = 0;
      item.el.play();
    }
  }

  function advance() {
    current = (current + 1) % items.length;
    show(current);
    scheduleNext();
  }

  function scheduleNext() {
    setTimeout(advance, items[current].duration);
  }

  scheduleNext();
})();
