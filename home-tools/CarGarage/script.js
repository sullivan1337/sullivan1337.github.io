/**
 * Garage Tracker — Interactive Carousel, Lazy Image Loader & Maintenance Modal
 */
(function () {
    "use strict";

    const AUTOPLAY_DURATION_MS = 10000;
    const SWIPE_THRESHOLD_PX = 48;
    const DRAG_CLICK_GUARD_PX = 12;

    const vehicles = Array.isArray(window.GARAGE_VEHICLES) ? window.GARAGE_VEHICLES : [];
    const currentCars = vehicles.filter((v) => v.status === "current");
    const pastCars = vehicles.filter((v) => v.status === "past");

    // Inline SVG Icons
    const ICON_PAUSE =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
        '<rect x="6" y="4" width="4" height="16" rx="1"></rect>' +
        '<rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>';
    const ICON_PLAY =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
        '<polygon points="6,4 20,12 6,20"></polygon></svg>';
    const ICON_ZOOM =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
        '<line x1="11" y1="8" x2="11" y2="14"></line><line x1="8" y1="11" x2="14" y2="11"></line></svg>';
    const ICON_WRENCH =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>';

    // DOM References
    const statCurrentEl = document.getElementById("stat-current");
    const statPastEl = document.getElementById("stat-past");
    const carouselCounterEl = document.getElementById("carousel-counter");
    const carouselShell = document.getElementById("carousel-shell");
    const carouselViewport = document.getElementById("carousel-viewport");
    const carListEl = document.getElementById("car-list");
    const prevBtn = document.getElementById("carousel-prev");
    const nextBtn = document.getElementById("carousel-next");
    const autoplayBtn = document.getElementById("autoplay-btn");
    const autoplayIconEl = document.getElementById("autoplay-icon");
    const autoplayLabelEl = document.getElementById("autoplay-label");
    const autoplayProgressEl = document.getElementById("autoplay-progress");
    const thumbnailsEl = document.getElementById("thumbnails");

    const pastCountEl = document.getElementById("past-count");
    const pastSearchEl = document.getElementById("past-search");
    const filterChipsEl = document.getElementById("filter-chips");
    const pastGridEl = document.getElementById("past-cars-grid");
    const pastEmptyEl = document.getElementById("past-empty");

    const specModalEl = document.getElementById("spec-modal");
    const modalBadgesEl = document.getElementById("modal-badges");
    const modalBodyEl = document.getElementById("modal-body");
    const modalPrevBtn = document.getElementById("modal-prev");
    const modalNextBtn = document.getElementById("modal-next");
    const modalCloseBtn = document.getElementById("modal-close");

    const lightboxEl = document.getElementById("photo-lightbox");
    const lightboxImgEl = document.getElementById("lightbox-img");
    const lightboxCaptionEl = document.getElementById("lightbox-caption");
    const lightboxCloseBtn = document.getElementById("lightbox-close");

    // State
    const totalCurrent = currentCars.length;
    let trackIndex = totalCurrent > 1 ? 1 : 0; // 1..N are real slides; 0=last clone; N+1=first clone
    let isTransitioning = false;
    let snapFallbackTimer = null;

    let isUserPaused = false;
    let isHoverPaused = false;
    let autoplayElapsed = 0;
    let lastFrameTime = null;
    let rafId = null;

    let activeFilter = "all";
    let searchQuery = "";
    let activeModalVehicleId = null;
    let lastFocusedElement = null;

    // Helpers
    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function categoryLabel(cat) {
        switch (cat) {
            case "truck": return "Truck";
            case "suv": return "SUV";
            case "ev": return "EV";
            case "motorcycle": return "Motorcycle";
            default: return "Car";
        }
    }

    function shortTorque(car) {
        const hw = car.wheelHardware || {};
        if (car.category === "motorcycle") {
            const rear = (hw.rearAxleTorque || "").split("[")[0].trim();
            return rear ? "Rear " + rear : "";
        }
        return (hw.torque || "").split("[")[0].trim();
    }

    function shortOilOrPower(car) {
        if (car.category === "ev") return "Electric Drivetrain";
        if (car.engineOil) {
            const cap = (car.engineOil.capacity || "").split("w/")[0].trim();
            const w = (car.engineOil.summerWeight || "").split("(")[0].trim();
            return [cap, w].filter(Boolean).join(" · ");
        }
        return "";
    }

    // =========================================================================
    // Deterministic IntersectionObserver Lazy Loader
    // =========================================================================

    let lazyObserver = null;

    function loadImage(img) {
        if (!img) return;
        const src = img.getAttribute("data-src");
        const frame = img.closest(".media-frame");
        if (!src) {
            if (img.complete && img.naturalWidth > 0) {
                img.classList.add("is-loaded");
                if (frame) frame.classList.add("has-loaded");
            }
            return;
        }

        img.decoding = "async";
        img.addEventListener(
            "load",
            function onLoad() {
                img.classList.add("is-loaded");
                if (frame) frame.classList.add("has-loaded");
            },
            { once: true }
        );
        img.addEventListener(
            "error",
            function onError() {
                if (frame) frame.classList.add("has-error");
            },
            { once: true }
        );

        img.setAttribute("src", src);
        img.removeAttribute("data-src");
        if (lazyObserver) {
            lazyObserver.unobserve(img);
        }
    }

    function initLazyObserver() {
        if (!("IntersectionObserver" in window)) {
            document.querySelectorAll("img[data-src]").forEach(loadImage);
            return;
        }
        lazyObserver = new IntersectionObserver(
            function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        loadImage(entry.target);
                    }
                });
            },
            {
                root: null,
                rootMargin: "140px 0px",
                threshold: 0.01
            }
        );
    }

    function observeLazyImage(img) {
        if (!img) return;
        if (lazyObserver) {
            lazyObserver.observe(img);
        } else {
            loadImage(img);
        }
    }

    function ensureSlideImagesLoaded(logicalIdx) {
        if (totalCurrent === 0) return;
        const targets = new Set([
            ((logicalIdx % totalCurrent) + totalCurrent) % totalCurrent,
            (((logicalIdx - 1) % totalCurrent) + totalCurrent) % totalCurrent,
            (((logicalIdx + 1) % totalCurrent) + totalCurrent) % totalCurrent
        ]);

        const slides = carListEl.querySelectorAll(".car-slide");
        slides.forEach(function (slide) {
            const idx = Number(slide.getAttribute("data-logical-index"));
            if (targets.has(idx)) {
                loadImage(slide.querySelector("img"));
            }
        });
    }

    // =========================================================================
    // Render Current Garage Carousel & Thumbnails
    // =========================================================================

    function buildSlideElement(car, logicalIdx, isClone) {
        const slide = document.createElement("article");
        slide.className = "car-slide";
        slide.setAttribute("data-id", car.id);
        slide.setAttribute("data-logical-index", String(logicalIdx));
        if (isClone) {
            slide.setAttribute("aria-hidden", "true");
            slide.tabIndex = -1;
        } else {
            slide.setAttribute("role", "button");
            slide.tabIndex = 0;
            slide.setAttribute("aria-label", "View maintenance specs for " + car.name);
        }

        const torqueBadge = shortTorque(car);
        const oilBadge = shortOilOrPower(car);

        // Eagerly load Slide 0 (and its clone) immediately; others lazy-load on navigation
        const imgAttr = logicalIdx === 0
            ? 'src="' + escapeHtml(car.image) + '" fetchpriority="high"'
            : 'data-src="' + escapeHtml(car.image) + '"';

        slide.innerHTML =
            '<div class="media-frame slide-media">' +
                '<img ' + imgAttr + ' alt="' + escapeHtml(car.name) + '" class="lazy-img" draggable="false">' +
            '</div>' +
            '<div class="slide-footer">' +
                '<div class="slide-meta">' +
                    '<h3 class="slide-title">' + escapeHtml(car.name) + '</h3>' +
                    '<p class="slide-subtitle">' + escapeHtml(car.subtitle) + '</p>' +
                '</div>' +
                '<div class="slide-cta-group">' +
                    (torqueBadge ? '<span class="quick-spec-chip">' + escapeHtml(torqueBadge) + '</span>' : '') +
                    (oilBadge ? '<span class="quick-spec-chip">' + escapeHtml(oilBadge) + '</span>' : '') +
                    '<span class="specs-btn-label">' + ICON_WRENCH + '<span>Specs</span></span>' +
                '</div>' +
            '</div>';

        const img = slide.querySelector("img");
        if (logicalIdx === 0 && img) {
            if (img.complete && img.naturalWidth > 0) {
                img.classList.add("is-loaded");
                slide.querySelector(".media-frame").classList.add("has-loaded");
            } else {
                img.addEventListener("load", function () {
                    img.classList.add("is-loaded");
                    slide.querySelector(".media-frame").classList.add("has-loaded");
                }, { once: true });
            }
        }

        return slide;
    }

    function renderCurrentCarousel() {
        carListEl.innerHTML = "";
        thumbnailsEl.innerHTML = "";

        if (totalCurrent === 0) return;

        if (totalCurrent > 1) {
            // Leading clone of the last slide
            carListEl.appendChild(buildSlideElement(currentCars[totalCurrent - 1], totalCurrent - 1, true));
        }

        currentCars.forEach(function (car, idx) {
            carListEl.appendChild(buildSlideElement(car, idx, false));

            const thumbBtn = document.createElement("button");
            thumbBtn.type = "button";
            thumbBtn.className = "thumbnail-btn";
            thumbBtn.setAttribute("role", "tab");
            thumbBtn.setAttribute("data-index", String(idx));
            thumbBtn.setAttribute("aria-label", "Show " + car.name);
            thumbBtn.innerHTML =
                '<div class="media-frame">' +
                    '<img src="' + escapeHtml(car.image) + '" alt="' + escapeHtml(car.name) + ' thumbnail" class="lazy-img" decoding="async">' +
                '</div>';
            const tImg = thumbBtn.querySelector("img");
            if (tImg.complete && tImg.naturalWidth > 0) {
                tImg.classList.add("is-loaded");
                thumbBtn.querySelector(".media-frame").classList.add("has-loaded");
            } else {
                tImg.addEventListener("load", function () {
                    tImg.classList.add("is-loaded");
                    thumbBtn.querySelector(".media-frame").classList.add("has-loaded");
                }, { once: true });
            }

            thumbBtn.addEventListener("click", function () {
                goToLogicalIndex(idx);
                resetAutoplayProgress();
            });
            thumbnailsEl.appendChild(thumbBtn);
        });

        if (totalCurrent > 1) {
            // Trailing clone of the first slide
            carListEl.appendChild(buildSlideElement(currentCars[0], 0, true));
        }

        setTrackPosition(trackIndex, false);
        updateCarouselIndicators(0);
        ensureSlideImagesLoaded(0);
    }

    // =========================================================================
    // Seamless Infinite Carousel Mechanics
    // =========================================================================

    function getLogicalIndex(idx) {
        if (totalCurrent <= 1) return 0;
        return ((idx - 1) % totalCurrent + totalCurrent) % totalCurrent;
    }

    function updateCarouselIndicators(logicalIdx) {
        if (carouselCounterEl) {
            carouselCounterEl.textContent = (logicalIdx + 1) + " / " + totalCurrent;
        }
        const thumbButtons = thumbnailsEl.querySelectorAll(".thumbnail-btn");
        thumbButtons.forEach(function (btn, i) {
            const active = i === logicalIdx;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-selected", active ? "true" : "false");
        });
    }

    function setTrackPosition(idx, animate) {
        if (!animate) {
            carListEl.classList.add("no-transition");
            carListEl.style.transform = "translate3d(-" + idx * 100 + "%, 0, 0)";
            void carListEl.offsetHeight; // Force reflow before restoring transitions
            carListEl.classList.remove("no-transition");
        } else {
            carListEl.classList.remove("no-transition");
            carListEl.style.transform = "translate3d(-" + idx * 100 + "%, 0, 0)";
        }
    }

    function normalizeBoundaryIfNeeded() {
        if (totalCurrent <= 1) return;
        if (trackIndex === totalCurrent + 1) {
            trackIndex = 1;
            setTrackPosition(trackIndex, false);
        } else if (trackIndex === 0) {
            trackIndex = totalCurrent;
            setTrackPosition(trackIndex, false);
        }
        isTransitioning = false;
        if (snapFallbackTimer) {
            clearTimeout(snapFallbackTimer);
            snapFallbackTimer = null;
        }
    }

    function goToTrack(newTrackIdx) {
        if (totalCurrent <= 1) return;
        // Rapid-click guard: settle any pending boundary snap first
        if (trackIndex === totalCurrent + 1 || trackIndex === 0) {
            normalizeBoundaryIfNeeded();
        }
        trackIndex = Math.max(0, Math.min(totalCurrent + 1, newTrackIdx));
        isTransitioning = true;
        const logical = getLogicalIndex(trackIndex);
        updateCarouselIndicators(logical);
        ensureSlideImagesLoaded(logical);
        setTrackPosition(trackIndex, true);

        if (snapFallbackTimer) clearTimeout(snapFallbackTimer);
        snapFallbackTimer = setTimeout(normalizeBoundaryIfNeeded, 580);
    }

    function nextSlide() {
        if (totalCurrent <= 1) return;
        if (trackIndex >= totalCurrent + 1) normalizeBoundaryIfNeeded();
        goToTrack(trackIndex + 1);
    }

    function prevSlide() {
        if (totalCurrent <= 1) return;
        if (trackIndex <= 0) normalizeBoundaryIfNeeded();
        goToTrack(trackIndex - 1);
    }

    function goToLogicalIndex(logicalIdx) {
        if (totalCurrent <= 1) return;
        const clamped = ((logicalIdx % totalCurrent) + totalCurrent) % totalCurrent;
        goToTrack(clamped + 1);
    }

    carListEl.addEventListener("transitionend", function (event) {
        if (event.target === carListEl && event.propertyName === "transform") {
            normalizeBoundaryIfNeeded();
        }
    });

    // Pointer / Touch Swipe with Click Disambiguation
    let pointerDown = false;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let didSwipe = false;

    function handlePointerStart(clientX, clientY) {
        pointerDown = true;
        pointerStartX = clientX;
        pointerStartY = clientY;
        didSwipe = false;
        carListEl.classList.add("is-dragging");
    }

    function handlePointerMove(clientX, clientY) {
        if (!pointerDown) return;
        const dx = clientX - pointerStartX;
        const dy = clientY - pointerStartY;
        if (Math.abs(dx) > DRAG_CLICK_GUARD_PX && Math.abs(dx) > Math.abs(dy)) {
            didSwipe = true;
        }
    }

    function handlePointerEnd(clientX) {
        if (!pointerDown) return;
        pointerDown = false;
        carListEl.classList.remove("is-dragging");
        const dx = clientX - pointerStartX;
        if (dx <= -SWIPE_THRESHOLD_PX) {
            didSwipe = true;
            nextSlide();
            resetAutoplayProgress();
        } else if (dx >= SWIPE_THRESHOLD_PX) {
            didSwipe = true;
            prevSlide();
            resetAutoplayProgress();
        }
    }

    carouselViewport.addEventListener("touchstart", function (e) {
        if (e.target.closest(".carousel-arrow")) return;
        const t = e.touches[0];
        handlePointerStart(t.clientX, t.clientY);
    }, { passive: true });

    carouselViewport.addEventListener("touchmove", function (e) {
        const t = e.touches[0];
        handlePointerMove(t.clientX, t.clientY);
    }, { passive: true });

    carouselViewport.addEventListener("touchend", function (e) {
        if (!pointerDown) return;
        const t = e.changedTouches[0];
        handlePointerEnd(t.clientX);
    }, { passive: true });

    carouselViewport.addEventListener("mousedown", function (e) {
        if (e.button !== 0 || e.target.closest(".carousel-arrow")) return;
        handlePointerStart(e.clientX, e.clientY);
    });

    window.addEventListener("mousemove", function (e) {
        handlePointerMove(e.clientX, e.clientY);
    });

    window.addEventListener("mouseup", function (e) {
        if (!pointerDown) return;
        handlePointerEnd(e.clientX);
    });

    carListEl.addEventListener("click", function (e) {
        if (didSwipe) {
            didSwipe = false;
            return;
        }
        const slide = e.target.closest(".car-slide");
        if (!slide) return;
        const id = slide.getAttribute("data-id");
        if (id) openVehicleModal(id);
    });

    carListEl.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
            const slide = e.target.closest(".car-slide");
            if (!slide) return;
            e.preventDefault();
            const id = slide.getAttribute("data-id");
            if (id) openVehicleModal(id);
        }
    });

    prevBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        prevSlide();
        resetAutoplayProgress();
    });

    nextBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        nextSlide();
        resetAutoplayProgress();
    });

    // Autoplay & Progress Bar
    function isAutoplayPausedNow() {
        return (
            isUserPaused ||
            isHoverPaused ||
            totalCurrent <= 1 ||
            !specModalEl.hidden ||
            !lightboxEl.hidden ||
            document.hidden
        );
    }

    function updateAutoplayButtonUI() {
        autoplayBtn.classList.toggle("is-paused", isUserPaused);
        autoplayBtn.setAttribute("aria-pressed", isUserPaused ? "true" : "false");
        autoplayBtn.setAttribute(
            "aria-label",
            isUserPaused ? "Resume carousel autoplay" : "Pause carousel autoplay"
        );
        autoplayIconEl.innerHTML = isUserPaused ? ICON_PLAY : ICON_PAUSE;
        autoplayLabelEl.textContent = isUserPaused ? "Paused" : "Auto";
    }

    function resetAutoplayProgress() {
        autoplayElapsed = 0;
        autoplayProgressEl.style.width = "0%";
        lastFrameTime = performance.now();
    }

    function autoplayTick(now) {
        if (lastFrameTime === null) lastFrameTime = now;
        const delta = now - lastFrameTime;
        lastFrameTime = now;

        if (!isAutoplayPausedNow()) {
            autoplayElapsed += delta;
            const pct = Math.min(100, (autoplayElapsed / AUTOPLAY_DURATION_MS) * 100);
            autoplayProgressEl.style.width = pct.toFixed(2) + "%";
            if (autoplayElapsed >= AUTOPLAY_DURATION_MS) {
                autoplayElapsed = 0;
                autoplayProgressEl.style.width = "0%";
                nextSlide();
            }
        }
        rafId = requestAnimationFrame(autoplayTick);
    }

    autoplayBtn.addEventListener("click", function () {
        isUserPaused = !isUserPaused;
        updateAutoplayButtonUI();
    });

    carouselShell.addEventListener("mouseenter", function () {
        isHoverPaused = true;
    });

    carouselShell.addEventListener("mouseleave", function () {
        isHoverPaused = false;
        lastFrameTime = performance.now();
    });

    document.addEventListener("visibilitychange", function () {
        lastFrameTime = performance.now();
    });

    // =========================================================================
    // Render Past Garage Grid (Strict Lazy Loading via data-src only)
    // =========================================================================

    function renderPastCars() {
        pastGridEl.innerHTML = "";

        pastCars.forEach(function (car) {
            const card = document.createElement("button");
            card.type = "button";
            card.className = "car-card";
            card.setAttribute("data-id", car.id);
            card.setAttribute("data-category", car.category);
            card.setAttribute("data-search", (car.name + " " + car.subtitle + " " + car.year + " " + car.category).toLowerCase());
            card.setAttribute("aria-label", "View maintenance specs for " + car.name);

            const torqueText = shortTorque(car);
            const showCategoryBadge = car.category === "ev" || car.category === "motorcycle";

            card.innerHTML =
                '<div class="media-frame card-media">' +
                    (showCategoryBadge ? '<span class="card-badge-overlay">' + escapeHtml(categoryLabel(car.category)) + '</span>' : '') +
                    '<img data-src="' + escapeHtml(car.image) + '" alt="' + escapeHtml(car.name) + '" class="lazy-img">' +
                '</div>' +
                '<div class="card-body">' +
                    '<div class="card-title-row">' +
                        '<h3 class="card-title">' + escapeHtml(car.name) + '</h3>' +
                    '</div>' +
                    '<p class="card-subtitle">' + escapeHtml(car.subtitle) + '</p>' +
                    '<div class="card-footer">' +
                        '<span>' + escapeHtml(torqueText || categoryLabel(car.category)) + '</span>' +
                        '<span class="card-spec-hint">Specs &rarr;</span>' +
                    '</div>' +
                '</div>';

            card.addEventListener("click", function () {
                openVehicleModal(car.id);
            });

            pastGridEl.appendChild(card);
            observeLazyImage(card.querySelector("img"));
        });
    }

    function matchesCategoryFilter(category, filter) {
        if (filter === "all") return true;
        if (filter === "truck-suv") return category === "truck" || category === "suv";
        return category === filter;
    }

    function applyPastFilters() {
        const query = searchQuery.trim().toLowerCase();
        const cards = pastGridEl.querySelectorAll(".car-card");
        let visibleCount = 0;

        cards.forEach(function (card) {
            const cat = card.getAttribute("data-category");
            const haystack = card.getAttribute("data-search") || "";
            const matchCat = matchesCategoryFilter(cat, activeFilter);
            const matchText = !query || haystack.includes(query);
            const show = matchCat && matchText;
            card.hidden = !show;
            if (show) visibleCount++;
        });

        pastCountEl.textContent = String(visibleCount);
        pastEmptyEl.hidden = visibleCount > 0;
    }

    pastSearchEl.addEventListener("input", function () {
        searchQuery = pastSearchEl.value;
        applyPastFilters();
    });

    filterChipsEl.addEventListener("click", function (e) {
        const chip = e.target.closest(".filter-chip");
        if (!chip) return;
        activeFilter = chip.getAttribute("data-filter") || "all";
        filterChipsEl.querySelectorAll(".filter-chip").forEach(function (btn) {
            btn.classList.toggle("is-active", btn === chip);
        });
        applyPastFilters();
    });

    // =========================================================================
    // Vehicle Maintenance & Fitment Modal
    // =========================================================================

    function getNavigableVehicleIds() {
        const ids = currentCars.map((c) => c.id);
        pastGridEl.querySelectorAll(".car-card").forEach(function (card) {
            if (!card.hidden) {
                ids.push(card.getAttribute("data-id"));
            }
        });
        return ids;
    }

    function renderStatCards(car) {
        const hw = car.wheelHardware || {};

        if (car.category === "motorcycle") {
            const oil = car.engineOil || {};
            return (
                '<div class="stat-grid">' +
                    '<div class="spec-stat-card is-primary">' +
                        '<span class="spec-stat-label">Axle &amp; Pinch Torque</span>' +
                        '<div class="oil-weight-row">' +
                            '<div class="oil-season-line"><span class="oil-season-tag">Rear Axle</span><span class="oil-season-val">' + escapeHtml(hw.rearAxleTorque) + '</span></div>' +
                            '<div class="oil-season-line"><span class="oil-season-tag">Front Axle</span><span class="oil-season-val">' + escapeHtml(hw.frontAxleTorque) + '</span></div>' +
                            (hw.pinchBoltTorque ? '<div class="oil-season-line"><span class="oil-season-tag">Pinch Bolts</span><span class="oil-season-val">' + escapeHtml(hw.pinchBoltTorque) + '</span></div>' : '') +
                        '</div>' +
                    '</div>' +
                    '<div class="spec-stat-card">' +
                        '<span class="spec-stat-label">Engine Oil Capacity</span>' +
                        '<span class="spec-stat-value">' + escapeHtml(oil.capacity) + '</span>' +
                        '<span class="spec-stat-detail">Drain plug: ' + escapeHtml(oil.drainPlugTorque) + ' &middot; ' + escapeHtml(oil.interval) + '</span>' +
                    '</div>' +
                    '<div class="spec-stat-card">' +
                        '<span class="spec-stat-label">OEM Oil Weight (Wet-Clutch JASO)</span>' +
                        '<div class="oil-weight-row">' +
                            '<div class="oil-season-line"><span class="oil-season-tag">Summer</span><span class="oil-season-val">' + escapeHtml(oil.summerWeight) + '</span></div>' +
                            '<div class="oil-season-line"><span class="oil-season-tag">Winter / Cold</span><span class="oil-season-val">' + escapeHtml(oil.winterWeight) + '</span></div>' +
                        '</div>' +
                        '<span class="spec-stat-detail">' + escapeHtml(oil.oemSpec) + '</span>' +
                    '</div>' +
                    '<div class="spec-stat-card">' +
                        '<span class="spec-stat-label">Chain, Sprockets &amp; Slack</span>' +
                        '<span class="spec-stat-value">' + escapeHtml(hw.chainSpec) + '</span>' +
                        '<span class="spec-stat-detail">' + escapeHtml(hw.notes) + '</span>' +
                    '</div>' +
                '</div>'
            );
        }

        if (car.category === "ev") {
            const ev = car.evDrivetrain || {};
            return (
                '<div class="stat-grid">' +
                    '<div class="spec-stat-card is-primary">' +
                        '<span class="spec-stat-label">Wheel Lug Torque</span>' +
                        '<span class="spec-stat-value">' + escapeHtml(hw.torque) + '</span>' +
                        '<span class="spec-stat-detail">' + escapeHtml(hw.notes) + '</span>' +
                    '</div>' +
                    '<div class="spec-stat-card">' +
                        '<span class="spec-stat-label">Drive Unit Fluid</span>' +
                        '<span class="spec-stat-value">No Engine Oil</span>' +
                        '<span class="spec-stat-detail">' + escapeHtml(ev.driveUnitFluid) + '</span>' +
                    '</div>' +
                    '<div class="spec-stat-card">' +
                        '<span class="spec-stat-label">HV Coolant &amp; Brake Schedule</span>' +
                        '<span class="spec-stat-detail"><strong>Coolant:</strong> ' + escapeHtml(ev.batteryCoolant) + '</span>' +
                        '<span class="spec-stat-detail"><strong>Brakes:</strong> ' + escapeHtml(ev.brakeFluidNote) + '</span>' +
                    '</div>' +
                    '<div class="spec-stat-card">' +
                        '<span class="spec-stat-label">Bolt Pattern &amp; Hub Specs</span>' +
                        '<span class="spec-stat-value">' + escapeHtml(hw.boltPattern) + ' &middot; CB ' + escapeHtml(hw.centerBore) + '</span>' +
                        '<span class="spec-stat-detail">' + escapeHtml(hw.fastener) + ' &middot; Rotate: ' + escapeHtml(ev.rotationInterval) + '</span>' +
                    '</div>' +
                '</div>'
            );
        }

        // Standard ICE / Hybrid Cars, Trucks & SUVs
        const oil = car.engineOil || {};
        return (
            '<div class="stat-grid">' +
                '<div class="spec-stat-card is-primary">' +
                    '<span class="spec-stat-label">Wheel Lug Torque</span>' +
                    '<span class="spec-stat-value">' + escapeHtml(hw.torque) + '</span>' +
                    '<span class="spec-stat-detail">' + escapeHtml(hw.notes) + '</span>' +
                '</div>' +
                '<div class="spec-stat-card">' +
                    '<span class="spec-stat-label">Engine Oil Capacity</span>' +
                    '<span class="spec-stat-value">' + escapeHtml(oil.capacity) + '</span>' +
                    '<span class="spec-stat-detail">Drain plug: ' + escapeHtml(oil.drainPlugTorque) + ' &middot; ' + escapeHtml(oil.interval) + '</span>' +
                '</div>' +
                '<div class="spec-stat-card">' +
                    '<span class="spec-stat-label">OEM Oil Weights</span>' +
                    '<div class="oil-weight-row">' +
                        '<div class="oil-season-line"><span class="oil-season-tag">Summer</span><span class="oil-season-val">' + escapeHtml(oil.summerWeight) + '</span></div>' +
                        '<div class="oil-season-line"><span class="oil-season-tag">Winter</span><span class="oil-season-val">' + escapeHtml(oil.winterWeight) + '</span></div>' +
                    '</div>' +
                    '<span class="spec-stat-detail">' + escapeHtml(oil.oemSpec) + '</span>' +
                '</div>' +
                '<div class="spec-stat-card">' +
                    '<span class="spec-stat-label">Bolt Pattern &amp; Hub Specs</span>' +
                    '<span class="spec-stat-value">' + escapeHtml(hw.boltPattern) + ' &middot; CB ' + escapeHtml(hw.centerBore) + '</span>' +
                    '<span class="spec-stat-detail">' + escapeHtml(hw.fastener) + '</span>' +
                '</div>' +
            '</div>'
        );
    }

    function renderPackagesTable(car) {
        const pkgs = Array.isArray(car.wheelTirePackages) ? car.wheelTirePackages : [];
        if (pkgs.length === 0) return "";

        const rows = pkgs
            .map(function (p) {
                return (
                    '<tr>' +
                        '<td class="pkg-name-cell">' + escapeHtml(p.package) + '</td>' +
                        '<td data-label="Front Wheel">' + escapeHtml(p.frontWheel) + '</td>' +
                        '<td data-label="Rear Wheel">' + escapeHtml(p.rearWheel) + '</td>' +
                        '<td data-label="Front Tire">' + escapeHtml(p.frontTire) + '</td>' +
                        '<td data-label="Rear Tire">' + escapeHtml(p.rearTire) + '</td>' +
                        '<td data-label="Cold PSI">' + escapeHtml(p.coldPressure) + '</td>' +
                    '</tr>'
                );
            })
            .join("");

        return (
            '<section class="modal-section">' +
                '<h3 class="modal-section-title">Factory Wheel &amp; Tire Packages</h3>' +
                '<div class="packages-table-wrap">' +
                    '<table class="packages-table">' +
                        '<thead><tr>' +
                            '<th>Package / Trim</th>' +
                            '<th>Front Wheel</th>' +
                            '<th>Rear Wheel</th>' +
                            '<th>Front Tire</th>' +
                            '<th>Rear Tire</th>' +
                            '<th>Cold PSI</th>' +
                        '</tr></thead>' +
                        '<tbody>' + rows + '</tbody>' +
                    '</table>' +
                '</div>' +
            '</section>'
        );
    }

    function renderFluidsSection(car) {
        const items = Array.isArray(car.fluidsAndService) ? car.fluidsAndService : [];
        if (items.length === 0) return "";

        const cards = items
            .map(function (item) {
                return (
                    '<div class="fluid-item">' +
                        '<div class="fluid-item-top">' +
                            '<span class="fluid-name">' + escapeHtml(item.item) + '</span>' +
                            '<span class="fluid-interval">' + escapeHtml(item.interval) + '</span>' +
                        '</div>' +
                        '<span class="fluid-spec">' + escapeHtml(item.spec) + '</span>' +
                    '</div>'
                );
            })
            .join("");

        return (
            '<section class="modal-section">' +
                '<h3 class="modal-section-title">Fluids &amp; Service Intervals</h3>' +
                '<div class="fluids-grid">' + cards + '</div>' +
            '</section>'
        );
    }

    function openVehicleModal(vehicleId) {
        const car = vehicles.find((v) => v.id === vehicleId);
        if (!car) return;

        if (specModalEl.hidden) {
            lastFocusedElement = document.activeElement;
        }
        activeModalVehicleId = car.id;

        const statusBadgeClass = car.status === "current" ? "badge-current" : "badge-past";
        const statusText = car.status === "current" ? "Current Garage" : "Past Garage";
        const catBadgeClass =
            car.category === "ev" ? "badge-ev" : car.category === "motorcycle" ? "badge-motorcycle" : "";

        modalBadgesEl.innerHTML =
            '<span class="badge ' + statusBadgeClass + '">' + statusText + '</span>' +
            '<span class="badge ' + catBadgeClass + '">' + escapeHtml(categoryLabel(car.category)) + '</span>' +
            '<span class="badge">' + escapeHtml(car.year) + '</span>';

        const quickHighlights = [];
        const torqueText = shortTorque(car);
        if (torqueText) quickHighlights.push(torqueText);
        if (car.category !== "motorcycle" && car.wheelHardware && car.wheelHardware.boltPattern) {
            quickHighlights.push(car.wheelHardware.boltPattern);
        }
        const oilHighlight = shortOilOrPower(car);
        if (oilHighlight) quickHighlights.push(oilHighlight);

        modalBodyEl.innerHTML =
            '<div class="modal-hero">' +
                '<div class="media-frame modal-hero-media has-loaded" id="modal-hero-trigger" role="button" tabindex="0" aria-label="Open full-size photo of ' + escapeHtml(car.name) + '">' +
                    '<img src="' + escapeHtml(car.image) + '" alt="' + escapeHtml(car.name) + '" class="lazy-img is-loaded">' +
                    '<span class="zoom-pill">' + ICON_ZOOM + '<span>Full Photo</span></span>' +
                '</div>' +
                '<div class="modal-hero-info">' +
                    '<h2 id="modal-car-title" class="modal-car-title">' + escapeHtml(car.name) + '</h2>' +
                    '<p class="modal-car-subtitle">' + escapeHtml(car.subtitle) + '</p>' +
                    '<div class="modal-quick-highlights">' +
                        quickHighlights.map((h) => '<span class="highlight-chip">' + escapeHtml(h) + '</span>').join("") +
                    '</div>' +
                '</div>' +
            '</div>' +
            renderStatCards(car) +
            renderPackagesTable(car) +
            renderFluidsSection(car) +
            (car.serviceNotes
                ? '<div class="service-notes-box">' +
                    '<span class="service-notes-title">Garage &amp; Wrenching Notes</span>' +
                    '<p class="service-notes-text">' + escapeHtml(car.serviceNotes) + '</p>' +
                  '</div>'
                : '');

        const heroTrigger = document.getElementById("modal-hero-trigger");
        if (heroTrigger) {
            heroTrigger.addEventListener("click", function () {
                openLightbox(car);
            });
            heroTrigger.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openLightbox(car);
                }
            });
        }

        specModalEl.hidden = false;
        document.body.classList.add("modal-open");
        modalBodyEl.scrollTop = 0;
        modalCloseBtn.focus();
    }

    function stepVehicleModal(direction) {
        if (!activeModalVehicleId) return;
        const ids = getNavigableVehicleIds();
        if (ids.length <= 1) return;
        const idx = ids.indexOf(activeModalVehicleId);
        const nextIdx = idx === -1 ? 0 : (idx + direction + ids.length) % ids.length;
        openVehicleModal(ids[nextIdx]);
    }

    function closeVehicleModal() {
        specModalEl.hidden = true;
        activeModalVehicleId = null;
        if (lightboxEl.hidden) {
            document.body.classList.remove("modal-open");
        }
        lastFrameTime = performance.now();
        if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
            lastFocusedElement.focus();
        }
    }

    function openLightbox(car) {
        lightboxImgEl.src = car.image;
        lightboxImgEl.alt = car.name;
        lightboxCaptionEl.textContent = car.name + " — " + car.subtitle;
        lightboxEl.hidden = false;
        document.body.classList.add("modal-open");
        lightboxCloseBtn.focus();
    }

    function closeLightbox() {
        lightboxEl.hidden = true;
        lightboxImgEl.src = "";
        if (specModalEl.hidden) {
            document.body.classList.remove("modal-open");
        } else {
            const heroTrigger = document.getElementById("modal-hero-trigger");
            if (heroTrigger) heroTrigger.focus();
        }
        lastFrameTime = performance.now();
    }

    modalCloseBtn.addEventListener("click", closeVehicleModal);
    modalPrevBtn.addEventListener("click", function () { stepVehicleModal(-1); });
    modalNextBtn.addEventListener("click", function () { stepVehicleModal(1); });

    specModalEl.addEventListener("click", function (e) {
        if (e.target === specModalEl) closeVehicleModal();
    });

    lightboxCloseBtn.addEventListener("click", closeLightbox);
    lightboxEl.addEventListener("click", function (e) {
        if (e.target === lightboxEl || e.target === lightboxImgEl) closeLightbox();
    });

    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
            if (!lightboxEl.hidden) {
                e.preventDefault();
                closeLightbox();
            } else if (!specModalEl.hidden) {
                e.preventDefault();
                closeVehicleModal();
            }
            return;
        }

        if (!specModalEl.hidden && lightboxEl.hidden) {
            if (e.key === "ArrowLeft") {
                e.preventDefault();
                stepVehicleModal(-1);
            } else if (e.key === "ArrowRight") {
                e.preventDefault();
                stepVehicleModal(1);
            }
            return;
        }

        // Allow arrow navigation on main page when not typing in search
        if (
            specModalEl.hidden &&
            lightboxEl.hidden &&
            document.activeElement !== pastSearchEl
        ) {
            if (e.key === "ArrowLeft") {
                prevSlide();
                resetAutoplayProgress();
            } else if (e.key === "ArrowRight") {
                nextSlide();
                resetAutoplayProgress();
            }
        }
    });

    // =========================================================================
    // Initialize App
    // =========================================================================

    if (statCurrentEl) statCurrentEl.textContent = currentCars.length + " Current";
    if (statPastEl) statPastEl.textContent = pastCars.length + " Past";
    if (pastCountEl) pastCountEl.textContent = String(pastCars.length);

    initLazyObserver();
    renderCurrentCarousel();
    renderPastCars();
    updateAutoplayButtonUI();
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(autoplayTick);
})();
