/**
 * Portfolio interactions
 * - Sticky header state
 * - Mobile navigation
 * - Scroll-reveal animations
 * - Active nav link on scroll
 * - Back-to-top button
 * - Contact form mailto handler
 */
(() => {
  "use strict";

  const header = document.getElementById("site-header");
  const toggle = document.getElementById("nav-toggle");
  const menu = document.getElementById("nav-menu");
  const navLinks = Array.from(document.querySelectorAll(".nav__link"));
  const backToTop = document.getElementById("back-to-top");

  // ---------- Header scroll state ----------
  const onScroll = () => {
    const scrolled = window.scrollY > 10;
    if (header) header.classList.toggle("scrolled", scrolled);
    if (backToTop) backToTop.classList.toggle("visible", window.scrollY > 600);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // ---------- Mobile menu ----------
  if (toggle && menu) {
    const closeMenu = () => {
      menu.classList.remove("open");
      toggle.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
    };

    toggle.addEventListener("click", () => {
      const isOpen = menu.classList.toggle("open");
      toggle.classList.toggle("open", isOpen);
      toggle.setAttribute("aria-expanded", String(isOpen));
      toggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    });

    // Close menu when a nav link is clicked
    menu.addEventListener("click", (e) => {
      if (e.target.closest("a")) closeMenu();
    });

    // Close menu on Escape
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menu.classList.contains("open")) {
        closeMenu();
        toggle.focus();
      }
    });

    // Close menu when clicking outside
    document.addEventListener("click", (e) => {
      if (!menu.classList.contains("open")) return;
      if (header && header.contains(e.target)) return;
      closeMenu();
    });
  }

  // ---------- Scroll reveal ----------
  const revealEls = Array.from(document.querySelectorAll(".reveal"));
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if ("IntersectionObserver" in window && !prefersReduced) {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });

    revealEls.forEach((el) => revealObserver.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("visible"));
  }

  // ---------- Active nav link ----------
  const sections = Array.from(document.querySelectorAll("section[id]"));
  const setActiveLink = () => {
    const offset = 140;
    let currentId = "";
    for (const section of sections) {
      const top = section.offsetTop - offset;
      const bottom = top + section.offsetHeight;
      if (window.scrollY >= top && window.scrollY < bottom) {
        currentId = section.id;
      }
    }
    navLinks.forEach((link) => {
      const isActive = link.getAttribute("href") === `#${currentId}`;
      link.classList.toggle("active", isActive);
    });
  };
  window.addEventListener("scroll", setActiveLink, { passive: true });
  setActiveLink();

  // ---------- Back to top ----------
  backToTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  });

  // ---------- Header sound button & volume popover ----------
  const audio = document.getElementById("audioEl");
  const soundWrap = document.getElementById("soundWrap");
  const soundBtn = document.getElementById("soundBtn");
  const volumeRange = document.getElementById("volumeRange");
  const volumeValue = document.getElementById("volumeValue");
  const volumeMute = document.getElementById("volumeMute");

  if (audio) {
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    let playing = false;
    let lastVolume = 0.8;

    const setPopOpen = (open) => {
      if (soundWrap) soundWrap.classList.toggle("open", open);
      if (soundBtn) soundBtn.setAttribute("aria-expanded", String(open));
    };

    const renderSound = () => {
      if (!soundBtn) return;
      const audible = playing && audio.volume > 0;
      soundBtn.classList.toggle("is-off", !audible);
      soundBtn.setAttribute("aria-pressed", String(audible));
      soundBtn.setAttribute("aria-label", "Sound volume");
    };

    const tryAutoPlay = () => {
      if (playing || !audio.paused) return;
      // Try with sound first. If the browser blocks it, start muted
      // (always allowed) and unmute on the first gesture.
      audio.muted = false;
      audio.play().catch(() => {
        audio.muted = true;
        audio.play().catch(() => {
          playing = false;
          renderSound();
        });
      });
    };

    const unmute = () => {
      audio.muted = false;
      if (audio.paused) {
        // A user gesture just happened, so playing with sound is allowed now.
        audio.play().catch(() => {
          playing = false;
          renderSound();
        });
      }
      renderSound();
    };

    // Unmute as soon as the visitor interacts in any way.
    const unlockEvents = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"];
    const onFirstGesture = () => {
      unmute();
      if (!audio.paused && !audio.muted) {
        unlockEvents.forEach((evt) => document.removeEventListener(evt, onFirstGesture));
      }
    };
    unlockEvents.forEach((evt) => document.addEventListener(evt, onFirstGesture, { passive: true }));

    const applyVolume = (value) => {
      const next = clamp(Number(value) || 0, 0, 1);
      const pct = Math.round(next * 100);
      if (next > 0) lastVolume = next;
      audio.volume = next;
      if (volumeRange) {
        volumeRange.value = String(next);
        volumeRange.style.setProperty("--vol", `${pct}%`);
        volumeRange.setAttribute("aria-valuenow", String(next));
        volumeRange.setAttribute("aria-valuetext", `${pct}%`);
      }
      if (volumeValue) volumeValue.textContent = `${pct}%`;
      if (volumeMute) {
        const muted = next === 0;
        volumeMute.classList.toggle("is-muted", muted);
        volumeMute.setAttribute("aria-pressed", String(muted));
        volumeMute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
      }
      renderSound();
    };

    if (soundBtn && soundWrap) {
      soundBtn.addEventListener("click", () => {
        const isOpen = soundWrap.classList.contains("open");
        setPopOpen(!isOpen);
        audio.muted = false;
        if (audio.paused) {
          audio.play().catch(() => {
            playing = false;
            renderSound();
          });
        }
      });
    }

    if (volumeRange) {
      volumeRange.addEventListener("input", () => {
        audio.muted = false;
        applyVolume(volumeRange.value);
      });
    }

    if (volumeMute) {
      volumeMute.addEventListener("click", () => {
        audio.muted = false;
        applyVolume(audio.volume > 0 ? 0 : lastVolume);
      });
    }

    document.addEventListener("click", (e) => {
      if (soundWrap && soundWrap.classList.contains("open") && !soundWrap.contains(e.target)) {
        setPopOpen(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && soundWrap && soundWrap.classList.contains("open")) {
        setPopOpen(false);
        soundBtn.focus();
      }
    });

    audio.addEventListener("play", () => {
      playing = true;
      renderSound();
    });
    audio.addEventListener("pause", () => {
      playing = false;
      renderSound();
    });

    applyVolume(0.8);
    renderSound();
    tryAutoPlay();
  }

  // ---------- Contact form (mailto fallback) ----------
  const form = document.getElementById("contact-form");
  const note = document.getElementById("form-note");

  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      note.textContent = "";

      const name = form.elements.name.value.trim();
      const email = form.elements.email.value.trim();
      const message = form.elements.message.value.trim();

      if (!name || !email || !message) {
        note.style.color = "#fca5a5";
        note.textContent = "Please fill in all fields.";
        return;
      }

      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (!emailOk) {
        note.style.color = "#fca5a5";
        note.textContent = "Please enter a valid email address.";
        return;
      }

      const subject = encodeURIComponent(`Portfolio contact from ${name}`);
      const body = encodeURIComponent(`Hi,\n\n${message}\n\n---\nFrom: ${name}\nEmail: ${email}`);

      window.location.href = `mailto:you@example.com?subject=${subject}&body=${body}`;

      note.style.color = "#a7f3d0";
      note.textContent = "Your mail app should open with the message ready to send.";
      form.reset();
    });
  }

  // ---------- Embedded project (METHOD section) ----------
  const embedFrame = document.querySelector(".project-embed__frame");
  if (embedFrame) {
    // The embedded project reports its height, so the frame fits exactly
    // and scrolling over it stays in sync with the page.
    window.addEventListener("message", (event) => {
      if (event.source !== embedFrame.contentWindow) return;
      const data = event.data;
      if (data && data.type === "jejemethod:height" && Number(data.height) > 0) {
        embedFrame.style.height = `${Math.ceil(Number(data.height))}px`;
      }
    });
  }

  // ---------- Footer year ----------
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
})();


