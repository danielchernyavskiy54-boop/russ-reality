#!/usr/bin/python3 -I
"""Interactive SOMO setup. Only request the schema. Never print a response or a key."""

import getpass
import hmac
import http.client
import os
from pathlib import Path
import re
import resource
import ssl
import stat
import subprocess
import sys
import tempfile
import warnings
import xml.etree.ElementTree as XML
import zlib


HOST = "api.mlsgrid.com"
SCHEMA = "/v2/$metadata?$filter=OriginatingSystemName%20eq%20%27somo%27"
LIMIT = 16 * 1024 * 1024
STORE = Path.home() / ".config/russ-idx-stage"
FILE = "mls-grid-token.cred"
# Check only names used in the private importer, never data or annotations.
FIELDS = frozenset(
    "OriginatingSystemName ListingKey ModificationTimestamp MlgCanView MlgCanUse "
    "StandardStatus InternetEntireListingDisplayYN InternetAddressDisplayYN "
    "ListPrice ListingId ListOfficeName ListOfficePhone ListOfficeEmail City "
    "UnparsedAddress StateOrProvince PostalCode CountyOrParish PropertyType PropertySubType "
    "StreetNumber StreetDirPrefix StreetName StreetSuffix StreetDirSuffix UnitNumber "
    "ListAgentFullName BedroomsTotal BathroomsFull BathroomsHalf LivingArea "
    "LotSizeAcres GarageSpaces YearBuilt PhotosCount Latitude Longitude PublicRemarks "
    "OriginalEntryTimestamp AssociationFee AssociationFeeFrequency SubdivisionName TaxAnnualAmount".split()
)


class SetupError(Exception):
    """Safe to show in the terminal. Never include provider text."""


def token_bytes(raw):
    secret = raw.strip()
    if secret[:7].lower() == b"bearer ":
        secret = secret[7:].strip()
    if not re.fullmatch(rb"[a-zA-Z0-9._~+/-]{16,8192}=*", secret):
        raise SetupError("Copy only the Access Token from MLS Grid. Check for spaces or missing text.")
    return secret


def credential(action, value):
    command = ["/usr/bin/systemd-creds", action, "--user", "--name=mls-grid-token"]
    if action == "decrypt":
        command.append("--refuse-null")
    result = subprocess.run(
        command + ["-", "-"], input=value, capture_output=True, timeout=30, check=False
    )
    if result.returncode or not result.stdout:
        raise SetupError("Private credential storage is unavailable. Run on the server as your normal user.")
    return result.stdout


def parse_schema(data, encoding):
    if len(data) > LIMIT:
        raise SetupError("Schema exceeded the size limit.")
    if encoding in ("gzip", "deflate"):
        dec = zlib.decompressobj(31 if encoding == "gzip" else 15)
        data = dec.decompress(data, LIMIT + 1)
        if len(data) > LIMIT or not dec.eof or dec.unused_data:
            raise SetupError("Incomplete or oversized compressed schema.")
    elif encoding not in ("", "identity"):
        raise SetupError("Unexpected schema encoding.")
    if b"\0" in data or b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise SetupError("Unexpected schema format.")
    root = XML.fromstring(data)
    if root.tag.split("}")[-1] != "Edmx":
        raise SetupError("MLS Grid did not return an OData schema.")
    prop = root.find(".//{*}EntityType[@Name='Property']")
    if prop is None:
        raise SetupError("Property metadata is unavailable. Check the active SOMO source in MLS Grid.")
    names = {field.get("Name") for field in prop.findall("{*}Property")}
    if "ListingKey" not in names or "ModificationTimestamp" not in names:
        raise SetupError("The SOMO schema needs review before listing access can be tested.")
    return sorted(FIELDS - names)


def check_metadata(secret):
    connection = http.client.HTTPSConnection(HOST, timeout=25, context=ssl.create_default_context())
    try:
        connection.request("GET", SCHEMA, headers={
            "Authorization": b"Bearer " + token_bytes(secret),
            "Accept": "application/xml",
            "Accept-Encoding": "gzip, deflate",
        })
        response = connection.getresponse()
        if response.status in (401, 403):
            raise SetupError(f"MLS Grid returned {response.status}. Check the token and active SOMO source.")
        if response.status == 429:
            raise SetupError("MLS Grid rate limit reached. Wait before checking again.")
        if response.status != 200:
            raise SetupError(f"MLS Grid returned HTTP {int(response.status)}. No redirect or retry attempted.")
        return parse_schema(response.read(LIMIT + 1), response.getheader("Content-Encoding", "").strip().lower())
    finally:
        connection.close()


def connect(folder, check_only=False):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = folder.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise SetupError("The credential directory must be private and owned by your user.")
    target = folder / FILE
    if check_only:
        if not target.is_file() or target.is_symlink():
            raise SetupError("No encrypted staging token saved. Run russ-mls without arguments first.")
        return check_metadata(credential("decrypt", target.read_bytes()))
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SetupError("Use a private, interactive terminal. Do not pipe or pass the token as an argument.")
    print("Russ Realty  /  SOMO staging only")
    print("One request to api.mlsgrid.com checks the field names. No listings or photos will be requested.")
    if target.exists() or target.is_symlink():
        raise SetupError("A token is already saved. Use russ-mls --check to verify it.")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        raw = getpass.getpass("Paste the MLS Grid access token, then press Enter (input hidden): ")
    secret = token_bytes(raw.encode())
    sealed = credential("encrypt", secret)
    if not hmac.compare_digest(secret, credential("decrypt", sealed)):
        raise SetupError("Secure storage check failed.")
    missing = check_metadata(secret)
    # Write only ciphertext. A concurrent invocation must never replace a saved token.
    with tempfile.NamedTemporaryFile(dir=folder) as tmp:
        tmp.write(sealed)
        tmp.flush()
        os.fsync(tmp.fileno())
        os.link(tmp.name, target)
    print("Token encrypted and saved on this server.")
    return missing


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    os.umask(0o077)
    try:
        if sys.argv[1:] not in ([], ["--check"]):
            raise SetupError("Run russ-mls without arguments. Enter the token only at the hidden prompt.")
        missing = connect(STORE, bool(sys.argv[1:]))
        print("SOMO metadata OK. No listing import or website changes.")
        if missing:
            print("Review these importer fields before use:", ", ".join(missing))
    except (EOFError, KeyboardInterrupt):
        sys.exit("Canceled.")
    except SetupError as exc:
        sys.exit(str(exc))
    except Exception:
        sys.exit("Check failed. Verify network access and secure storage. Do not share the token.")
