"""Offline checks for the public parcel screen. Uses synthetic geometry."""
import runpy
import unittest
from pathlib import Path

screen = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/scout-land.py"))["screen"]
FRAME = {"center": [0, 0], "size": 800}


def rectangle(x, y, w, h, **fields):
    ring = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]
    return {"geometry": {"rings": [ring]}, "attributes": fields}


def address(x, y, number):
    return {"geometry": {"x": x, "y": y},
            "attributes": {"FULL_ADDRE": f"{number} N EXAMPLE ST", "COMP_STR_N": "N EXAMPLE ST"}}


def lot(x=0, zone="R-1", num="1"):
    return rectangle(x, 0, 25, 38, LOT_NUMBER=num, ZONING=zone, SUBDIVISION="Example")


def check(points=None, lots=None, homes=None, permits=None):
    return screen(FRAME, points if points is not None else [address(12, 19, 123)],
                  lots if lots is not None else [lot()],
                  homes if homes is not None else [rectangle(31, 5, 13, 24)], permits or set())


class Review(unittest.TestCase):
    def test_numbered_lot(self):
        row, = check()
        self.assertEqual(row["number"], 123)
        self.assertEqual(row["sqft"], 10226)
        self.assertEqual(row["name"], "N EXAMPLE ST")
        self.assertNotIn("owner", row)

    def test_missing_results_are_not_empty_lots(self):
        self.assertFalse(check(homes=[]))
        self.assertFalse(check(homes=[rectangle(350, 5, 15, 20)]))
        self.assertFalse(check(lots=[]))
        self.assertFalse(check(points=[]))

    def test_positive_evidence_wins(self):
        self.assertFalse(check(permits={("N EXAMPLE ST", 123)}))
        self.assertFalse(check(homes=[rectangle(10, 2, 13, 17)]))
        self.assertFalse(check(homes=[rectangle(25.5, 5, 15, 20)]))
        self.assertFalse(check(homes=[rectangle(16, 5, 0, 0), rectangle(60, 10, 20, 20)]))
        self.assertTrue(check(permits={("N EXAMPLE ST", 124)}))

    def test_only_clear_single_matches_qualify(self):
        self.assertFalse(check(points=[address(0.5, 10, 123)]))
        self.assertFalse(check(points=[address(12, 19, 123), address(7, 15, 121)]))
        self.assertFalse(check(lots=[lot(), lot(35)]))
        self.assertFalse(check(lots=[lot(), lot(1, num="2")]))
        self.assertFalse(check(lots=[lot(zone="NC")]))
        self.assertFalse(check(lots=[lot(num="COMMON AREA")]))


if __name__ == "__main__":
    unittest.main()
