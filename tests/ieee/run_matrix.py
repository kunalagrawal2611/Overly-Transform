"""Build and test the public IEEE example in the web and standalone apps."""
import argparse, json, os, subprocess, sys, threading, tempfile, zipfile
from verify_ieee import ENGINE_PROFILES, check_run
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

FLAGS = {"default": [], "none": ["--font-render-hinting=none"],
            "slight": ["--font-render-hinting=slight"], "full": ["--font-render-hinting=full"]}
LABELS = ["Inspect labels (3)", "Table I · p. 1 → Table I · p. 2 · Page changed",
          "Equation 1 · p. 1 · Label matched", "Figure 1 · p. 1 · Label matched"]

def check(page, url):
    errors = []
    page.set_default_timeout(60000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator("#pdfExample").click()
    page.locator("#pfDiff[data-state=done]").wait_for()
    def el(s):
        return page.locator("#pf" + s)
    assert "Pixel counts can vary by browser." in el("Hint").inner_text()
    assert el("Summary").inner_text() == "1 changed · 1 adjusted only"
    assert el("Count").inner_text() == "6 regions"
    assert el("Object").locator("option").all_text_contents() == LABELS
    moves = el("Match").locator("option").all_text_contents()
    assert len(moves) == 2 and moves[0] == "Compare text (1)" and moves[1].startswith("p. 1 → p. 2 · ")
    with page.expect_download() as download:
        el("Report").click()
    assert download.value.suggested_filename == "pdf-comparison.md"
    md = Path(download.value.path()).read_bytes()
    boxes = []
    for n in range(1, 7):
        el("Later").click()
        assert el("Count").inner_text() == f"Region {n} of 6"
        page.wait_for_function("()=>document.querySelectorAll('.pfFocus').length===2")
        pair = page.locator(".pfFocus").evaluate_all(
            "els=>els.map(e=>[e.style.left,e.style.top,e.style.width,e.style.height])")
        assert len(pair) == 2 and pair[0] == pair[1]
        # Browsers serialize CSS percentages with limited precision.
        coords = [float(s.removesuffix("%")) * size / 100
                  for s,size in zip(pair[0], (918,1188,918,1188))]
        assert all(abs(c-round(c)) < 0.01 for c in coords), coords
        box = [round(c) for c in coords]
        assert box not in boxes
        boxes.append(box)
    el("Object").select_option("0")
    page.wait_for_function("()=>document.querySelectorAll('.pfObjectFocus').length===2")
    assert page.locator("#proof canvas").evaluate_all(
        'els=>els.map(e=>e.getAttribute("aria-label"))') == ["Original PDF page 1","Adjusted PDF page 2"]
    assert not errors, errors
    return md, boxes

def ready(locator):
    # Settle the viewport before real pointer input, including in Firefox.
    locator.wait_for(state="visible")
    locator.evaluate("el => el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})")
    locator.click(trial=True)
    return locator


def check_conversion(page):
    page.locator("#pfClose").click()
    page.locator("#demoTop").click()
    page.locator("#targetMain option").first.wait_for(state="attached")
    omit = page.locator("[name=aiStatement][value=omit]")
    if omit.is_visible():
        ready(omit).check()
        assert omit.is_checked()
    ready(page.locator("#convert")).click()
    page.locator("#results").wait_for()
    assert page.locator("#resultPassed").inner_text().strip() == "11 / 11"
    button = ready(page.locator("#downloadZip"))
    with page.expect_download() as event:
        button.click()
    with zipfile.ZipFile(event.value.path()) as archive:
        assert archive.testzip() is None
        assert any(name.endswith(".tex") for name in archive.namelist())


def main():
    if not __debug__:
        raise RuntimeError("Run without Python optimization to enable assertions")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=["all", *ENGINE_PROFILES], default="all")
    parser.add_argument("--pinned", action="store_true",
                        help="Require the original count for each reference profile")
    parser.add_argument("--output", type=Path, help="New folder for reports and results")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    args.docs = root / "docs"
    with tempfile.TemporaryDirectory() as tmp:
        if args.output is None:
            args.output = Path(tmp) / "reports"
        args.output.mkdir(parents=True, exist_ok=False)
        subprocess.run([sys.executable, str(root/"scripts"/"build-offline.py"), tmp], check=True)
        version = json.loads((root/"package.json").read_text())["version"]
        args.offline = Path(tmp) / f"Overleaf_Transform_v{version}.html"
        run(args)


def run(args):
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(args.docs.resolve()), **kw)
        def log_message(self, *a):
            pass
        def guess_type(self, path):
            return "text/javascript" if path.endswith(".mjs") else super().guess_type(path)
    with ThreadingHTTPServer(("127.0.0.1",0), Handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        local = f"http://127.0.0.1:{server.server_port}/"
        rows = []
        engines = list(ENGINE_PROFILES) if args.engine == "all" else [args.engine]
        try:
            for engine in engines:
                for profile in ENGINE_PROFILES[engine]:
                    flags = FLAGS[profile] if engine == "chromium" else []
                    browser = getattr(pw, engine).launch(
                        executable_path=os.getenv(engine.upper() + "_PATH"), args=flags)
                    try:
                        rows.extend(check_profile(browser, engine, profile, flags, args, local))
                    finally:
                        browser.close()
        finally:
            server.shutdown()
    expected = 4 * sum(len(ENGINE_PROFILES[engine]) for engine in engines)
    assert len(rows) == expected
    (args.output / "results.json").write_text(json.dumps(rows, indent=2) + "\n", encoding="utf8")
    print(f"PASS {len(rows)} IEEE comparisons and sample conversions across {len(engines)} engine(s)")


def check_profile(browser, engine, profile, flags, args, local):
    baseline = None
    print(engine, browser.version, profile, flush=True)
    for variant, url in [("offline", args.offline.resolve().as_uri()), ("web", local)]:
        for width in [1280, 360]:
            offline = variant == "offline"
            # Simulated offline mode can block file navigation in WebKit.
            # Block HTTP(S) for standalone files and restrict web runs to loopback.
            page = browser.new_page(offline=offline and engine != "webkit", reduced_motion="reduce",
                                    viewport={"width": width, "height": 860}, accept_downloads=True)
            blocked, errors = [], []
            def guard(route):
                if not offline and route.request.url.startswith(local):
                    route.continue_()
                else:
                    blocked.append(route.request.url)
                    route.abort()
            page.route("http://**/*", guard)
            page.route("https://**/*", guard)
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            name = f"{engine}-{profile}-{variant}-{width}.md"
            try:
                md, boxes = check(page, url)
                (args.output / name).write_bytes(md)
                stats = check_run(md, boxes, profile, baseline, args.pinned,
                                  engine=engine, version=browser.version)
                if baseline is None:
                    baseline = md
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth && "
                                     "document.getElementById('proof').scrollWidth <= innerWidth+1")
                check_conversion(page)
                assert not blocked and not errors, (blocked, errors)
            finally:
                page.close()
            result = "PROFILE_MATCH" if not stats["profile_delta"] else "OBSERVED_VARIANT"
            print(name, stats["pixels"], result, "11/11", flush=True)
            yield dict(file=name, engine=engine, version=browser.version, profile=profile,
                       flags=flags, **stats, boxes=boxes, conversion_checks=11, external_requests=0)


if __name__ == "__main__":
    main()
