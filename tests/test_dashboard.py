"""Optional end-to-end tests using a local Chrome installation."""

import csv
import unittest
from datetime import datetime

from test_server import RunningServer

try:
    from playwright.sync_api import expect, sync_playwright
except ImportError:
    sync_playwright = None


@unittest.skipUnless(sync_playwright, "Install Playwright for dashboard tests")
class DashboardTest(RunningServer):
    def setUp(self):
        self.start([
            {"path": "/rack/a/speed", "default": 10, "writable": True, "min": 0, "max": 100},
            {"path": "/rack/b/speed", "default": 0, "writable": False, "min": 0, "max": 100},
            {"path": "/rack/run", "default": True, "writable": True},
        ])
        playwright = sync_playwright().start()
        self.addCleanup(playwright.stop)
        browser = playwright.chromium.launch(channel="chrome")
        self.addCleanup(browser.close)
        self.page = browser.new_page()
        self.page.goto(self.root)
        expect(self.page.locator("#status")).to_have_text("Connected")

    def test_nested_folders_and_inline_edits(self):
        speed = self.page.get_by_label("/rack/a/speed", exact=True)
        locked = self.page.get_by_label("/rack/b/speed", exact=True)
        self.page.locator("summary").first.click()
        expect(speed).to_be_hidden()
        self.page.get_by_text("Expand all").click()
        speed.fill("35")
        speed.press("Escape")
        expect(speed).to_have_value("10")
        speed.fill("41")
        speed.press("Enter")
        expect(self.page.locator("#notice")).to_contain_text("updated")
        self.assertEqual(self.read()["/rack/a/speed"], 41)
        locked.click()
        expect(self.page.locator("#notice")).to_contain_text("read only")
        self.assertEqual(self.read()["/rack/b/speed"], 0)

    def test_series_settings_and_paused_export(self):
        page = self.page
        page.get_by_label("Plot /rack/a/speed").check()
        page.get_by_label("Plot /rack/run").check()
        expect(page.locator(".seriesRow")).to_have_count(2)
        page.get_by_label("Color /rack/run").fill("#673399")
        page.get_by_label("Axis /rack/run").select_option("right")
        page.keyboard.press("Escape")
        expect(page.locator("#legend")).to_contain_text("On · R")
        page.wait_for_function("parseInt(document.querySelector('#summary').textContent) >= 8")
        page.get_by_role("button", name="Pause").click()
        self.assertEqual(self.write("/rack/a/speed", 50), 204)
        expect(page.get_by_label("/rack/a/speed", exact=True)).to_have_value("50")
        expect(page.locator("#legend")).to_contain_text("10 · L")
        page.locator("#from").fill("-1")
        page.locator("#to").fill("-0.2")
        with page.expect_download() as download:
            page.get_by_text("Save CSV").click()
        with download.value.path().open() as stream:
            header, *rows = csv.reader(stream)
        self.assertEqual(header, ["timestamp_utc", "/rack/a/speed", "/rack/run"])
        self.assertGreater(len(rows), 1)
        self.assertTrue(all(row[1:] == ["10", "1"] for row in rows))
        times = [datetime.fromisoformat(row[0].replace("Z", "+00:00")) for row in rows]
        # UTC timestamps have millisecond precision, while offsets use a monotonic clock.
        self.assertLessEqual((times[-1] - times[0]).total_seconds(), 0.801)
        page.get_by_role("button", name="Resume").click()
        expect(page.locator("#legend")).to_contain_text("50 · L")


if __name__ == "__main__":
    unittest.main()
