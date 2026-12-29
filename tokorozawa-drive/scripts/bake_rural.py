"""Bake the four seeded field textures in a single local Chromium tab."""
import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

game = Path(__file__).resolve().parents[1]
target = game / "assets/textures/rural"
files = {"grove": "treeAtlas", "tea": "teaGrain", "rice": "botanicalAtlas", "cloud": "cloudTexture"}


def main():
    target.mkdir(parents=True, exist_ok=True)
    origin = "http://127.0.0.1"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            page = browser.new_page(service_workers="block")
            page.route("**/*", lambda request: request.abort())
            page.route(origin + "/", lambda request: request.fulfill(content_type="text/html", body="<body></body>"))
            for path in ("scripts/rural-textures.js", "js/rural-site.js"):
                page.route(origin + "/" + path, lambda route: route.fulfill(
                    content_type="application/javascript", path=game / route.request.url.removeprefix(origin + "/")))
            page.goto(origin + "/")
            for name, generator in files.items():
                encoded = page.evaluate("""async fn => {
                  const source = await import('/scripts/rural-textures.js');
                  return source[fn]().toDataURL('image/webp', .94);
                }""", generator)
                header, data = encoded.split(",", 1)
                if header != "data:image/webp;base64":
                    raise ValueError(header)
                output = target / (name + ".webp")
                print(output.name, output.write_bytes(base64.b64decode(data)))
        finally:
            browser.close()


if __name__ == "__main__":
    main()
