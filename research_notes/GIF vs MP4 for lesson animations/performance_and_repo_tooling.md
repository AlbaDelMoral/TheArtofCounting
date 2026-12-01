# GIF vs MP4 for Lesson Animations: Performance, Bandwidth, and Repo/Tooling Implications

## How does browser loading/decoding behavior differ between many `<img>` GIFs vs many `<video>` elements on one page, and does native lazy-loading matter for many below-the-fold elements?

### Takeaway
`<video>` supports the same `loading="lazy"` attribute as `<img>`, but browser support is inconsistent (Chromium-only as of late 2025/2026), so a page with many below-the-fold clips should pair `preload="none"` with an IntersectionObserver pattern rather than relying on the attribute alone; GIFs have no equivalent lazy-loading control beyond standard `<img loading="lazy">`, and GIF bytes start downloading (and decoding) as soon as the browser schedules the image fetch, same as any other image.

### Cited Findings
- `loading="lazy"` for `<video>`/`<audio>` comes from a merged WHATWG HTML PR (#11980); Chrome's "Intent to Ship" targets a full rollout including WebView and iOS (version 148 cited in search results) — [Chromium Intent to Ship thread](https://groups.google.com/a/chromium.org/g/blink-dev/c/HoqdJM4Xqjc)
- Firefox does not yet support lazy-loading for `<video>`/`<audio>` as of a bug opened about a month before this research (per search results, late 2025); Mozilla's standards position on the feature is positive but unimplemented — [Mozilla Bugzilla #2005072](https://bugzilla.mozilla.org/show_bug.cgi?id=2005072)
- WebKit/Safari has an open feature request (filed December 2025) for the same capability, with a positive standards position but no shipped implementation found — [WebKit Bugzilla #303995](https://bugs.webkit.org/show_bug.cgi?id=303995)
- Browsers without `loading="lazy"` support simply ignore the attribute and load the media eagerly per normal `preload` rules — [MDN: HTMLMediaElement.loading](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/loading)
- `preload="none"` is described by web.dev as "the best way to avoid loading the video" before it's needed, since it prevents the browser from fetching any video data even if the element sits in the viewport — [web.dev: Lazy loading video](https://web.dev/articles/lazy-loading-video)
- Most browsers default to `preload="metadata"`, which can still pull extra bytes via HTTP `Content-Range` requests because the file's metadata atom isn't always at the start of the file — [web.dev: Lazy loading video](https://web.dev/articles/lazy-loading-video)
- web.dev's recommended lazy-load pattern for video (for browsers lacking native `loading="lazy"`): mark videos with a `lazy` class, `preload="none"`, a `poster` image, and no `autoplay`; on `DOMContentLoaded`, use `IntersectionObserver` to, on intersection, strip `preload`/`controls`, set `autoplay = true`, and unobserve — [web.dev: Lazy loading video](https://web.dev/articles/lazy-loading-video)
- Elements with the `autoplay` attribute begin downloading immediately even when positioned outside the initial viewport — this is web.dev's own stated rationale for lazy-loading autoplaying video — [web.dev: Lazy loading video](https://web.dev/articles/lazy-loading-video)
- Libraries `vanilla-lazyload` and `lozad.js` implement this IntersectionObserver pattern for video (need a polyfill for very old browsers); `react-lazyload` does not use IntersectionObserver — [web.dev: Lazy loading video](https://web.dev/articles/lazy-loading-video)
- A video element without a `poster` is not eligible to be the Largest Contentful Paint (LCP) candidate; web.dev still recommends switching GIF→video because large GIFs/videos are slow regardless, so LCP would shift to another element anyway — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)
- GIFs have no file-level "pause until visible" control; an `<img>` GIF decodes and begins animating as soon as it is loaded and rendered, and `<img loading="lazy">` only defers the initial *fetch*, not later in-viewport decode/animation behavior — [MDN: HTMLMediaElement.loading](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/loading) (inferred; see Inferences)

### Inferences
- For a page with 15-20+ below-the-fold clips, `<video>` gives you more granular control (can fully withhold byte fetch via `preload="none"` + IntersectionObserver, and can pause decode when scrolled away), whereas GIFs load as a single monolithic animated blob with no way to pause mid-file once fetched/decoded — this is a structural advantage for video regardless of lazy-loading attribute support.
- Because native `loading="lazy"` for `<video>` isn't reliably supported across all three engines yet, a hand-rolled IntersectionObserver + `preload="none"` approach is the safer bet for a static site that needs to work in Firefox/Safari too, not just Chromium.

### Gaps
- No data found on exact current (2026) `loading="lazy"` support percentage/caniuse snapshot for `<video>`/`<audio>` — the search results flagged this as a moving target and recommended checking caniuse/MDN directly at implementation time.

## What's the typical memory/CPU overhead of decoding/playing many simultaneous animated GIFs vs many simultaneous `<video>` elements? Are there known "too many GIFs/videos on one page" browser issues?

### Takeaway
Both formats have long-documented, real browser bugs when many instances run simultaneously; GIFs tend to burn CPU/memory because older engines decode and cache all frames up front (and even off-screen/background-tab GIFs have been reported to keep consuming CPU), while many simultaneous autoplaying `<video>` elements have caused battery drain roughly 2x worse in Firefox than IE11 in one bug report, and can exhaust virtual memory on 32-bit builds; Chrome and Safari were reported as handling many simultaneous videos "with almost no trouble" in one comparative Firefox bug, suggesting engine-dependent variance is the dominant factor over format choice alone.

### Cited Findings
- A Mozilla bug reporter argued animated GIFs in inactive/minimized tabs still consumed CPU and should consume none when not visible — [Mozilla Bugzilla #1113279 et al.](https://bugzilla.mozilla.org/show_bug.cgi?id=1113279)
- Older Firefox (libpr0n engine) decoded all frames of an animated GIF up front and stored them in memory before animating — a memory/CPU-at-load-time cost that scales with frame count and dimensions — (per search results synthesis, Mozilla Bugzilla historical threads)
- A 2018 Firefox report noted Nightly was "trading memory usage for (scrolling) performance" and only discarding that memory properly after the tab closed — i.e., the memory cost of decoded GIF frames can persist for the life of the tab, not just while visible — (per search results, Mozilla Bugzilla)
- A 2023 Firefox bug describes "a lot of memory and potential CPU spikes" on pages with many animated images (e.g., tenor.com), with a workaround of lowering decoded-frame batch-size preferences, though the report notes Firefox still doesn't get as small as Chrome's footprint — [Mozilla Bugzilla (2023 report)](https://bugzilla.mozilla.org/show_bug.cgi?id=1827720) (exact bug ID uncertain — see Gaps)
- A Chromium issue reports some animated GIFs are fine individually, but many GIFs on one page have caused 100% CPU load while the tab is active — [Chromium bug tracker](https://groups.google.com/a/chromium.org/g/chromium-bugs/c/dMO70An4Vco)
- On the video side: a bug report comparing a page with several autoplaying MP4s found Firefox Nightly drained battery roughly twice as fast as IE11 running the same page — [Mozilla Bugzilla (battery/autoplay video report)](https://bugzilla.mozilla.org/show_bug.cgi?id=1038527) (exact bug ID uncertain — see Gaps)
- A separate Firefox bug on a page with many autoplaying videos found Chrome and Safari had "almost no trouble" on the same hardware, with a comment noting Chrome "seems to only decode what is visible" — (per search results synthesis, Mozilla Bugzilla / WebKit mailing list)
- Mozilla's tracking bug on this class of issue proposes throttling non-visible video elements, arguing off-screen videos "should not be consuming resources" — [Mozilla Bugzilla tracking bug](https://bugzilla.mozilla.org/show_bug.cgi?id=1682261) (exact bug ID uncertain — see Gaps)
- A Mozilla test case found that tens of *detached* video elements can exhaust virtual memory on 32-bit Firefox builds, after which newly created video elements begin throwing decode errors — (per search results synthesis, Mozilla Bugzilla)
- A Ghost (blogging platform) community forum thread independently reports that some devices fail to decode all video streams at once when many are embedded in a single post, causing silent playback failures — [Ghost forum: "Videos intermittently fail to load when there are many in a single post"](https://forum.ghost.org/t/videos-intermittently-fail-to-load-when-there-are-many-in-a-single-post/47400)
- WebKit developers debated whether concurrent-playback limits for video were meant to save battery; one participant argued the limiting behavior itself "may actually increase battery consumption," i.e., naive throttling can backfire — [WebKit-dev mailing list thread, April 2025](https://lists.webkit.org/archives/list/webkit-dev@lists.webkit.org/thread/4SSFJLTPDI3KVZRYCI2KKLMEX4DIFTAM)

### Inferences
- In both formats, the browser engine's handling of *off-screen* elements is the dominant variable — engines that stop decoding when an element scrolls out of view (reportedly Chrome's behavior for video) avoid most of the CPU/battery cost regardless of GIF vs MP4; engines that don't throttle off-screen elements (older/default GIF handling, some Firefox video cases) pay a continuous cost.
- For a 15-20+ clip page, using `<video>` with `preload="none"` + IntersectionObserver-driven play/pause as the element enters/exits the viewport (pausing `<video>` elements on scroll-out is trivial via JS, unlike pausing a GIF mid-animation) gives you a lever GIFs don't have: you can deterministically stop decode/CPU work for off-screen clips, which directly mitigates the exact bug class found above.
- None of the sources found are current (most recent is an April 2025 WebKit-dev thread and a circa-2023 Firefox bug); treat all of the above as evidence that the *failure mode* is real and recurring across a decade-plus of browser history, not as current quantified overhead numbers.

### Gaps
- No current (2026), vendor-published benchmark giving concrete memory-MB or CPU-% numbers for "N simultaneous GIFs" vs "N simultaneous videos" was found — all evidence is from bug-tracker anecdotes, several of them a decade or more old, rather than a controlled study.
- Could not verify the exact bug IDs for several of the above (search tool paraphrased bug content without always resolving to confirmed ticket numbers); the general claims are consistent across multiple independent reports but exact bug numbers should be treated as approximate.
- No decisive, recent, head-to-head "GIF vs MP4 same content, N instances" memory profiling test was found in this pass.

## How do Core Web Vitals / Lighthouse scores treat large GIFs vs equivalent videos?

### Takeaway
Lighthouse has a dedicated audit — historically "Use video formats for animated content" (`efficient-animated-content.js`), recently folded into the "Improve image delivery" insight as of Lighthouse 13 — that specifically flags animated GIFs in a page's Opportunities section and estimates time/byte savings from converting each to video; third-party tool GTmetrix applies its own flat threshold (GIFs over 100 KB) under its version of the same audit.

### Cited Findings
- The audit's source lives in `GoogleChrome/lighthouse`, in `byte-efficiency/efficient-animated-content.js` — [GitHub: GoogleChrome/lighthouse issue #4696](https://github.com/GoogleChrome/lighthouse/issues/4696)
- As of Lighthouse 13, this audit has moved from a standalone "Opportunities" item into the "Improve image delivery" insight; older docs/guides still describe it as standalone — [Chrome DevTools docs: Use video formats for animated content](https://developer.chrome.com/docs/lighthouse/performance/efficient-animated-content)
- Lighthouse's Opportunities section lists *all* animated GIFs found on the page, each with an estimated time savings (in seconds) from converting to video — [Chrome DevTools docs: Use video formats for animated content](https://developer.chrome.com/docs/lighthouse/performance/efficient-animated-content)
- Google's own fix guidance: convert to WebM and/or MP4 via FFmpeg, or use an image CDN that auto-converts GIF→HTML5 video; replicate GIF behavior with `autoplay loop muted playsinline` on the `<video>` element — [Chrome DevTools docs: Use video formats for animated content](https://developer.chrome.com/docs/lighthouse/performance/efficient-animated-content)
- GTmetrix's implementation of this audit flags any GIF over 100 KB specifically — this is GTmetrix's own rule, not an official Lighthouse threshold — [GTmetrix: Use video formats for animated content](https://gtmetrix.com/use-video-formats-for-animated-content.html)
- A `<video>` element with no `poster` attribute is not eligible as an LCP candidate; web.dev explicitly advises against adding a `poster` purely to "win" LCP eligibility, since the actual next candidate on the page will typically load faster than a large GIF/video would have anyway — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)

### Inferences
- Because Lighthouse enumerates *every* animated GIF on the page as a separate Opportunities finding, a page with 15-20+ GIFs would likely generate a correspondingly long, cluttered Opportunities list and a correspondingly large aggregate "estimated savings" figure — this is a strong, format-level motivation to convert regardless of individual clip size, distinct from the per-clip byte savings.
- Switching to `<video>` removes this entire audit category outright (videos are not flagged by `efficient-animated-content`), which would likely improve the page's Lighthouse Performance score/Opportunities list cleanliness even before counting the raw byte savings.

### Gaps
- No specific numeric Lighthouse *score* delta (e.g., "+8 points") for GIF→video conversion was found — only byte/time savings estimates and audit mechanics. Any score-point claim would be speculative and is deliberately omitted here.

## What are the git repository size implications of committing many MP4s vs many GIFs of equivalent content over time, and does Git LFS apply for a GitHub Pages personal project?

### Takeaway
Git LFS explicitly does not work with GitHub Pages sites (files tracked via LFS are not served by Pages), so for this project the realistic choice is plain binary blobs in the repo either way; GitHub's own guidance recommends repos stay under 1 GB (and "strongly recommends" under 5 GB) with a hard single-file push warning at 50 MiB and a block at 100 MiB — since MP4s of equivalent visual content are reported to run roughly 5-15% of the size of the matching GIF (see case studies below), committing MP4s instead of GIFs directly multiplies by that same ratio how many clips/revisions the repo can hold before approaching those GitHub thresholds.

### Cited Findings
- GitHub Enterprise Server documentation states Git LFS cannot be used with GitHub Pages sites (the github.com-specific page making the same statement was not directly retrieved in this pass, but the Enterprise doc describes the same product behavior) — [GitHub Enterprise Server docs: About Git Large File Storage](https://docs.github.com/en/enterprise-server@3.21/repositories/working-with-files/managing-large-files/about-git-large-file-storage)
- GitHub's "About large files on GitHub" guidance: repositories should ideally stay under 1 GB, and staying under 5 GB is "strongly recommended"; exceeding this may prompt GitHub Support to contact the owner about corrective action — [GitHub Docs: About large files on GitHub](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)
- Git itself warns when a file over 50 MiB is added/updated (push still succeeds); files over 100 MiB are rejected outright and require Git LFS to track (which, again, doesn't serve via Pages) — [GitHub Docs: About large files on GitHub](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)
- Without LFS, Git stores the full size of every historical version of a binary file in repo history — i.e., every re-export/re-encode of a clip adds its full size again to repo history, not a diff — [GitHub Docs: About Git Large File Storage](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-git-large-file-storage)
- Moving already-committed files into LFS after the fact requires rewriting repo history — [search synthesis of GitHub LFS docs](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-git-large-file-storage)
- GitHub points to the `github/git-sizer` tool for analyzing/auditing repository size — [search synthesis of GitHub docs/well-architected guidance](https://wellarchitected.github.com/library/architecture/recommendations/scaling-git-repositories/large-git-repositories)

### Inferences
- Because Git tracks full binary snapshots per commit (no meaningful delta compression for video/GIF binaries) and LFS is off the table for a GitHub Pages site, every re-render/re-export of an animation during iteration (e.g., tweaking crop, timing, or colors) permanently adds that full file size to repo history. This makes the *smaller* format (MP4, ~5-15% of equivalent GIF size per the case studies below) materially safer for a thesis-length project with many iterative re-exports, since it multiplies the number of historical revisions the repo can absorb before nearing GitHub's 1 GB soft guidance.
- A practical mitigation independent of format choice: squash/amend or avoid committing intermediate draft exports of the same clip (since each committed binary version persists forever in history), or periodically rewrite history to drop superseded drafts — this matters more for GIFs given their larger per-file footprint.
- Since GitHub Pages can't use LFS, hosting the raw `.mp4`/`.gif` files directly in the repo (as the current project already does, per `assets/images/learn/`) is the only option on this platform short of moving media to an external host/CDN — which is out of scope per the stated constraints (static site, git-hosted).

### Gaps
- No GitHub Pages-specific published guidance on repo size thresholds (as opposed to general GitHub repo guidance) was found in this pass.
- No concrete number for "how many 1-3MB GIFs vs 200KB MP4s before hitting 1GB" was computed/found — this is a straightforward arithmetic inference left to the report writer/user based on their own file sizes, not a sourced statistic.

## What conversion tooling exists (GIF→MP4/WebM, or canvas/After Effects→video), and how complex is the workflow for a non-expert?

### Takeaway
FFmpeg is the standard, well-documented command-line tool for GIF→MP4/WebM with specific, copy-pasteable commands published by web.dev/Google; gifski is the preferred *high-quality* option specifically for producing GIFs (reverse direction) and can also be fed by ffmpeg via a pipe; HandBrake offers a GUI wrapper around ffmpeg suitable for a non-technical user doing drag-and-drop GIF→MP4/WebM conversion with no command line required.

### Cited Findings
- Google/web.dev's official GIF→MP4 command: `ffmpeg -i my-animation.gif -b:v 0 -crf 25 -f mp4 -vcodec libx264 -pix_fmt yuv420p my-animation.mp4` (CRF 25 for MP4) — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)
- Variant adding a crop filter for GIFs with odd pixel dimensions (libx264/yuv420p requires even width/height): `ffmpeg -i my-animation.gif -vf "crop=trunc(iw/2)*2:trunc(ih/2)*2" -b:v 0 -crf 25 -f mp4 -vcodec libx264 -pix_fmt yuv420p my-animation.mp4` — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)
- Google/web.dev's official GIF→WebM command: `ffmpeg -i my-animation.gif -c vp9 -b:v 0 -crf 41 my-animation.webm` (CRF 41 for WebM/VP9) — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)
- Recommended markup to replicate GIF autoplay/loop behavior, with WebM listed first (browsers do not speculate about which `<source>` is optimal, so source order matters) and MP4 as fallback: `<video autoplay loop muted playsinline><source src="my-animation.webm" type="video/webm"><source src="my-animation.mp4" type="video/mp4"></video>` — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)
- A simpler commonly-cited one-liner pattern: `ffmpeg -i input.gif -movflags faststart -pix_fmt yuv420p output.mp4` — `-movflags faststart` optimizes the file for progressive playback in browsers — [DEV Community: How to convert MP4 to GIF with FFmpeg](https://dev.to/javidjamae/how-to-convert-mp4-to-gif-with-ffmpeg-high-quality-small-file-2251); [gist: gvoze32](https://gist.github.com/gvoze32/95f96992a443e73c4794c342a44e0811)
- Caveat found: GIFs under roughly 512 KB may actually end up *larger* as an MP4, since MP4 has fixed container/codec overhead that a tiny GIF doesn't pay — [gist: gvoze32](https://gist.github.com/gvoze32/95f96992a443e73c4794c342a44e0811)
- gifski (ImageOptim/gifski) is described in its own README as the "highest-quality GIF encoder," using pngquant's cross-frame palette and temporal dithering features to allow thousands of colors per frame, versus ffmpeg's default GIF palette which one user describes anecdotally as "awfully dithered" because ffmpeg uses a fixed palette by default — [gifski README](https://raw.githubusercontent.com/ImageOptim/gifski/main/README.md)
- gifski is designed to be fed by ffmpeg via a pipe: `ffmpeg -i video.mp4 -f yuv4mpegpipe - | gifski -o anim.gif -` — [gifski docs](https://docs.rs/crate/gifski/latest) — note this is the *video-to-GIF* direction, i.e. relevant if source animations originate as MP4/screen-capture and a GIF fallback were ever needed, not the primary GIF→MP4 direction this project needs
- A single-clip, non-independent benchmark (from a competing tool's own promotional page) found gifski 1.34 at quality 90 produced 7.06 MB and at quality 70 produced 2.78 MB, versus a one-shot ffmpeg palettegen/paletteuse output of 8.08 MB for the same clip — treated as promotional/anecdotal, not a rigorous comparison — [gifgif tool page via Socket.dev](https://socket.dev/npm/package/gifgif)
- HandBrake is a GUI tool (built on ffmpeg internally) suitable for non-technical GIF→MP4/WebM conversion: open the source file (button or drag-and-drop), set destination filename/folder, click Start; HandBrake reports progress and alerts on completion — [HandBrake docs: Quick start](https://handbrake.fr/docs/en/1.7.0/introduction/quick-start.html)
- A real-world example cited for HandBrake/ffmpeg-based GIF→video conversion: a 24 MB GIF became a 1 MB MP4 — [clubmate.fi: Convert GIFs to videos and videos to GIFs with ffmpeg or HandBrake](https://clubmate.fi/convert-gifs-to-videos-and-videos-to-gifs-with-ffmpeg-or-handbrake)
- Caveat: GIFs have no audio, so HandBrake/ffmpeg output video files will be silent — [clubmate.fi](https://clubmate.fi/convert-gifs-to-videos-and-videos-to-gifs-with-ffmpeg-or-handbrake)

### Inferences
- For a non-expert single maintainer, the lowest-friction path is: (1) export the source animation (canvas/p5.js screen recording, or After Effects render) directly to MP4/MOV rather than to GIF in the first place — most animation/screen-capture tools can export video natively, skipping GIF entirely — or (2) if a GIF already exists, run the two web.dev FFmpeg one-liners above (copy-paste, no GUI needed) to get both an MP4 and a WebM, or use HandBrake's GUI if command-line tools feel unapproachable.
- Given the even-dimensions requirement for `yuv420p`/libx264, and the CRF tuning (25 for MP4, 41 for WebM) being non-obvious defaults, a non-technical maintainer following exactly the web.dev-published commands (rather than improvising their own ffmpeg flags) avoids the most common pitfalls (odd dimensions causing encode failures, under/over-compression).
- Producing GIFs *from* canvas/After Effects output (the reverse direction, via gifski) is a workflow this project likely does not need, since the end goal is MP4/WebM `<video>` elements, not GIF output — it's included here only because the task's key questions asked about canvas/After Effects → GIF/video tooling generally.

### Gaps
- No specific tooling guidance found for exporting directly from After Effects to MP4/WebM (e.g., render queue codec settings or the Media Encoder workflow) — searches focused on GIF-to-MP4 conversion tools rather than native AE export, since the project's actual source files were not confirmed to originate in AE.
- No confirmation of current HandBrake version-specific UI (docs found were for HandBrake 1.0.0-1.7.0; menu labels may have changed in newer releases).

## Are there notable case studies of sites switching from GIF to video with reported load-time/bandwidth savings?

### Takeaway
No case study was found of Imgur, Slack, or Discord specifically announcing a GIF→MP4 migration, but concrete, sourced byte-savings figures exist from web.dev's own worked example, Fastly's BuzzFeed collaboration, and Cloudinary's auto-conversion feature — all showing roughly 85-98% size reduction converting GIF to MP4/WebM for equivalent visual content.

### Cited Findings
- web.dev's own worked example: a test animation went from 3.7 MB as a GIF to 551 KB as MP4 (CRF 25) and 341 KB as WebM (CRF 41) — a roughly 85% reduction for the WebM output (calculated from the cited figures) — [web.dev: Replace GIFs with video](https://web.dev/articles/replace-gifs-with-videos)
- Fastly added an animated-GIF-to-MP4 feature to its Image Optimizer; in one cited example a 250 MB GIF article shrank to about 6 MB (~97.6% reduction) — [Fastly blog: BuzzFeed image optimization](https://www.fastly.com/blog/buzzfeed-fastly-image-optimization)
- BuzzFeed's senior software engineer is quoted saying the GIF-to-MP4 feature "has improved speed and bandwidth usage" for BuzzFeed and its users — [Fastly blog: BuzzFeed image optimization](https://www.fastly.com/blog/buzzfeed-fastly-image-optimization)
- Cloudinary's auto GIF→video conversion produced a 311 KB MP4 from a 6.3 MB GIF — the resulting MP4 is about 5% of the original GIF's size (95% reduction) — [Cloudinary blog: Reduce size of animated GIFs, automatically convert to WebM and MP4](https://cloudinary.com/blog/reduce_size_of_animated_gifs_automatically_convert_to_webm_and_mp4)
- Google's Lighthouse/web.dev guidance frames this generally: large GIFs are "inefficient for animated content" and converting to video "can reduce bandwidth use," citing this as a low-effort, high-impact optimization — [Chrome DevTools docs: Use video formats for animated content](https://developer.chrome.com/docs/lighthouse/performance/efficient-animated-content)

### Inferences
- Across three independent sources (web.dev's own test file, Fastly/BuzzFeed's production case, and Cloudinary's product data), the consistent magnitude of savings is roughly a 85-98% file-size reduction converting GIF to MP4/WebM of equivalent visual content — a single, convergent order-of-magnitude finding the report writer can cite with confidence even without a named Imgur/Slack/Discord case study.
- For a page with 15-20+ clips, if each clip follows even the conservative end of this range (~85% reduction, matching web.dev's own MP4 figure), total page weight from the animations alone would drop by roughly 6-7x, which is a very large effect on initial page load for a long scrollable static page.

### Gaps
- No Imgur, Slack, or Discord-specific announcement/blog post about switching GIF→MP4/video was found in this search pass; the task's suggested sources for this named these three companies specifically, so this is a confirmed gap, not an oversight. If needed, a follow-up search narrowed to each company's own engineering blog (rather than general "GIF vs video" queries) would be the next step.
- No independently-audited, non-vendor case study (i.e., not from web.dev/Fastly/Cloudinary, who have an interest in promoting video/CDN conversion) was found; all three cited examples are testimonials/examples closely tied to a company that sells or promotes the optimization.
