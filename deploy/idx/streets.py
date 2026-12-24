"""Build a read-only public basemap from verified Protomaps streets and Noto glyphs.

Only street tiles and glyphs are eligible. No Scout database, address index,
owner data or listing records are inputs. Write to a new path for each build.
"""
from pathlib import Path
from pmtiles.reader import MmapSource, Reader, all_tiles
from pmtiles.tile import Compression
import os
import sqlite3
import sys


def streets(archive, fonts, out):
    os.umask(0o077)
    with open(archive, "rb") as source:
        access = MmapSource(source)
        info = Reader(access).header()
        if info["tile_compression"] != Compression.GZIP:
            raise ValueError("Expected gzip-compressed Protomaps vector tiles")
        out.touch(exist_ok=False, mode=0o600)
        db = sqlite3.connect(out)
        try:
            db.executescript("""
                CREATE TABLE tile(z INTEGER,x INTEGER,y INTEGER,body BLOB,
                    PRIMARY KEY(z,x,y)) WITHOUT ROWID;
                CREATE TABLE glyph(name TEXT PRIMARY KEY,body BLOB) STRICT;
                CREATE TABLE license(text TEXT) STRICT;
            """)
            with db:
                license_file = fonts / "OFL.txt"
                if not license_file.is_file():
                    license_file = fonts.parent / "licenses.txt"
                license_text = license_file.read_text()
                if "SIL OPEN FONT LICENSE" not in license_text.upper():
                    raise ValueError("Missing glyph license")
                db.execute("INSERT INTO license VALUES(?)", (license_text,))
                for name in ("0-255", "256-511", "8192-8447"):
                    db.execute("INSERT INTO glyph VALUES(?,?)", (name, (fonts/(name+".pbf")).read_bytes()))
                db.executemany("INSERT INTO tile VALUES (?,?,?,?)",
                    ((*key,body) for key,body in all_tiles(access) if 5 <= key[0] <= 15))
            if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ValueError("Invalid tile database")
            print("Map tiles ready",db.execute("SELECT count(*),min(z),max(z) FROM tile").fetchone())
        finally:
            db.close()


if __name__ == "__main__":
    streets(*map(Path, sys.argv[1:]))
