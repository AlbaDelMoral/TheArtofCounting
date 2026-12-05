// nav menu — each main title (Numbers/Addition/Multiplication/Complex
// Operations) is a dropdown holding its 4 subtitles. Only the chapter
// currently scrolled into view has its dropdown open; the rest stay
// closed. The same links double as an anchor nav (click to jump) and a
// scroll-spy (highlight + open whichever chapter/subsection is in view).
(function () {
  const titles = Array.from(document.querySelectorAll(".point-line-plane-title"));
  if (!titles.length) return;

  // pair each title with the dropdown right after it in the markup
  const chapters = titles
    .filter((title) => title.tagName === "A")
    .map((title) => {
      const dropdown = title.nextElementSibling;
      const subLinks = Array.from(dropdown.querySelectorAll("a"));
      return { title, dropdown, subLinks };
    });

  function activateChapter(chapter) {
    chapters.forEach((c) => {
      const isThisOne = c === chapter;
      c.title.classList.toggle("is-active", isThisOne);
      c.dropdown.classList.toggle("is-open", isThisOne);
      if (!isThisOne) c.subLinks.forEach((l) => l.classList.remove("is-active"));
    });
  }

  // tiny dot between the line and the numbers, tracking the active subtitle
  function moveDot(chapter, activeLink) {
    const dot = chapter.dropdown.querySelector(".point-line-plane-dot");
    if (!dot || !activeLink) return;
    const top =
      activeLink.offsetTop + activeLink.offsetHeight / 2 - dot.offsetHeight / 2;
    dot.style.top = `${top}px`;
  }

  const allSubSections = [];
  chapters.forEach((chapter) => {
    chapter.subLinks.forEach((link) => {
      const section = document.querySelector(link.getAttribute("href"));
      if (section) allSubSections.push({ section, link, chapter });
    });
  });

  let activeMatch = allSubSections[0];

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const match = allSubSections.find((s) => s.section === entry.target);
        if (!match) return;

        activeMatch = match;
        activateChapter(match.chapter);
        match.chapter.subLinks.forEach((l) =>
          l.classList.toggle("is-active", l === match.link)
        );
        moveDot(match.chapter, match.link);
      });
    },
    { rootMargin: "-40% 0px -40% 0px" }
  );

  allSubSections.forEach(({ section }) => observer.observe(section));

  // every nav link's target section lives inside a .lesson-dropdown that's
  // collapsed (0 height) until its own .lesson-toggle has been clicked (see
  // the lesson-dropdowns IIFE below). Jumping to a link while its dropdown
  // is still closed used to scroll to wherever that collapsed box happened
  // to be, landing well past the intended section. So: open the right
  // dropdown first, then scroll once it has actually finished expanding.
  function openLessonDropdown(section) {
    const dropdown = section.closest(".lesson-dropdown");
    if (!dropdown || dropdown.classList.contains("is-open")) return null;
    dropdown.classList.add("is-open");
    const toggle = document.querySelector(
      `.lesson-toggle[aria-controls="${dropdown.dataset.dropdown}"]`
    );
    if (toggle) {
      toggle.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
    }
    return dropdown;
  }

  function jumpToLink(link) {
    const section = document.querySelector(link.getAttribute("href"));
    if (!section) return;
    const openedDropdown = openLessonDropdown(section);
    const scroll = () => section.scrollIntoView({ behavior: "smooth", block: "start" });
    if (openedDropdown) {
      let done = false;
      const runOnce = () => {
        if (done) return;
        done = true;
        scroll();
      };
      openedDropdown.addEventListener("transitionend", runOnce, { once: true });
      setTimeout(runOnce, 550); // fallback in case transitionend never fires
    } else {
      scroll();
    }
    history.replaceState(null, "", link.getAttribute("href"));
  }

  [...chapters.map((c) => c.title), ...chapters.flatMap((c) => c.subLinks)].forEach(
    (link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        jumpToLink(link);
      });
    }
  );

  // re-measure on resize/font-load — the subtitle text wraps differently at
  // different widths, which shifts each link's offsetTop
  function remeasureDot() {
    if (activeMatch) moveDot(activeMatch.chapter, activeMatch.link);
  }
  window.addEventListener("load", remeasureDot);
  window.addEventListener("resize", remeasureDot);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(remeasureDot);
  }
  remeasureDot();
})();


// lesson dropdowns — each main content section (Numbers/Addition/
// Multiplication/Complex Operations) can be shown/hidden independently by
// clicking its own heading. Purely a visibility toggle: it doesn't touch the
// sidebar index or scroll-spy above.
(function () {
  const pairs = Array.from(document.querySelectorAll(".lesson-toggle"))
    .map((toggle) => {
      const dropdown = toggle.nextElementSibling;
      if (!dropdown || !dropdown.classList.contains("lesson-dropdown")) return null;
      return { toggle, dropdown };
    })
    .filter(Boolean);

  // closing a dropdown shrinks the document's height along with it. If the
  // viewer had scrolled down past where the page now ends, there's no
  // content left under them to hold their position against, and the
  // browser clamps scrollY to the (shrinking) max every frame of the
  // collapse — doing that AT THE SAME TIME as the collapse covers whatever
  // distance there is to the section's own toggle in one 500ms beat, which
  // reads as a big yank when closing from deep inside a long section.
  // Instead: scroll up to the toggle FIRST, while the section is still its
  // full height (so nothing is fighting the browser's clamp), and only
  // start the collapse once that scroll has actually arrived.
  function setOpen(pair, isOpen) {
    function applyState() {
      pair.dropdown.classList.toggle("is-open", isOpen);
      pair.toggle.classList.toggle("is-open", isOpen);
      pair.toggle.setAttribute("aria-expanded", isOpen);
    }

    if (!isOpen) {
      const startY = window.scrollY;
      const toggleRect = pair.toggle.getBoundingClientRect();
      // land with the title centered in the viewport, not pinned to its
      // top edge — reads as a calmer resting point than top-aligned
      const toggleCenter = toggleRect.top + startY + toggleRect.height / 2;
      const targetY = toggleCenter - window.innerHeight / 2;
      if (startY > targetY) {
        // a fixed duration made this feel fast/blurry rather than smooth
        // when there was a lot of ground to cover (closing from deep in a
        // long section) — scale it with distance instead, capped so a
        // short hop up still feels snappy
        const distance = startY - targetY;
        const duration = Math.min(900, Math.max(300, distance * 0.18));
        const start = performance.now();
        const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const scrollUp = (now) => {
          const t = Math.min((now - start) / duration, 1);
          // behavior:"instant" — css/learn.css sets scroll-behavior:smooth
          // globally, which would otherwise turn every one of these
          // per-frame scrollTo calls into its own competing smooth-scroll,
          // stalling this hand-rolled animation almost in place
          window.scrollTo({
            left: window.scrollX,
            top: startY + (targetY - startY) * ease(t),
            behavior: "instant",
          });
          if (t < 1) {
            requestAnimationFrame(scrollUp);
          } else {
            applyState();
          }
        };
        requestAnimationFrame(scrollUp);
        return;
      }
    }

    applyState();
  }

  pairs.forEach((pair) => {
    pair.toggle.addEventListener("click", () => {
      setOpen(pair, !pair.dropdown.classList.contains("is-open"));
    });
  });

  // "close <section>" button at the end of each lesson — just collapses in
  // place, without scrolling the page, so the viewer isn't yanked away from
  // wherever they're currently looking; the collapse's own CSS transition
  // is what gives it a smooth, non-abrupt feel
  Array.from(document.querySelectorAll(".lesson-close")).forEach((button) => {
    const pair = pairs.find(
      (p) => p.dropdown.dataset.dropdown === button.dataset.dropdown
    );
    if (!pair) return;
    button.addEventListener("click", () => setOpen(pair, false));
  });
})();


// mobile-only: the index collapses to a slim dot handle docked in col 1
// (see css/learn.css); tapping it expands the full list out to the right.
// Tapping any link while expanded lets it jump as normal, then collapses
// the index back down to just the handle.
(function () {
  const plane = document.querySelector(".point-line-plane");
  const handle = document.querySelector(".point-line-plane-handle");
  if (!plane || !handle) return;

  function setExpanded(isExpanded) {
    plane.classList.toggle("is-expanded", isExpanded);
    handle.setAttribute("aria-expanded", isExpanded);
  }

  handle.addEventListener("click", () => {
    if (window.innerWidth > 768) return;
    setExpanded(!plane.classList.contains("is-expanded"));
  });

  plane.addEventListener("click", (e) => {
    if (window.innerWidth > 768) return;
    if (e.target.closest("a")) setExpanded(false);
  });

  document.addEventListener("click", (e) => {
    if (window.innerWidth > 768) return;
    if (!plane.contains(e.target) && !handle.contains(e.target)) setExpanded(false);
  });
})();
