#!/usr/bin/env python3
"""Spielt eine APK als Update über die installierte App ein. Daten bleiben erhalten.

    python update_app.py pfad/zur/app.apk [--serial emulator-5554] [--first-install]

Bricht ab, bevor etwas geändert wird, wenn Android die APK nicht als Update
annehmen würde: andere App-ID, andere Signatur oder nicht gestiegener
versionCode. Das Skript deinstalliert nie und legt nie eine zweite App an.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRADLE_FILES = ("app/build.gradle.kts", "app/build.gradle", "android/app/build.gradle")


class UpdateError(Exception):
    pass


def application_id():
    for name in GRADLE_FILES:
        path = ROOT / name
        if path.is_file():
            found = re.search(r"""^\s*applicationId\s*=?\s*["']([^"']+)["']""",
                              path.read_text(encoding="utf-8"), re.M)
            if found:
                return found.group(1)
    raise UpdateError("applicationId nicht in der Gradle-Datei gefunden")


def sdk_root():
    candidates = [os.environ.get("ANDROID_HOME"), os.environ.get("ANDROID_SDK_ROOT")]
    if os.environ.get("LOCALAPPDATA"):
        candidates.append(os.path.join(os.environ["LOCALAPPDATA"], "Android", "Sdk"))
    return [Path(c) for c in candidates if c and Path(c).is_dir()]


def tool(name):
    for sdk in sdk_root():
        folders = [sdk / "platform-tools"]
        folders += sorted((sdk / "build-tools").glob("*"), reverse=True,
                          key=lambda p: [int(n) for n in re.findall(r"\d+", p.name)])
        for folder in folders:
            for suffix in (".exe", ".bat", ""):
                if (folder / (name + suffix)).is_file():
                    return str(folder / (name + suffix))
    found = shutil.which(name)
    if not found:
        raise UpdateError(f"{name} nicht gefunden, bitte ANDROID_HOME setzen")
    return found


def run(*command, check=True):
    done = subprocess.run(command, capture_output=True, text=True,
                          encoding="utf-8", errors="replace")
    if check and done.returncode != 0:
        raise UpdateError(f"{Path(command[0]).name} {command[1]}: "
                          f"{(done.stderr or done.stdout).strip()[:400]}")
    return done.stdout


def apk_identity(apk):
    badging = run(tool("aapt"), "dump", "badging", str(apk))
    found = re.search(r"^package: name='([^']+)' versionCode='(\d+)'", badging, re.M)
    if not found:
        raise UpdateError(f"Paketdaten nicht lesbar: {apk}")
    return found.group(1), int(found.group(2))


def apk_certificates(apk):
    output = run(tool("apksigner"), "verify", "--print-certs", str(apk))
    certificates = set(re.findall(r"certificate SHA-256 digest:\s*([0-9a-fA-F]{64})", output))
    if not certificates:
        raise UpdateError(f"Keine gültige Signatur: {apk}")
    return certificates


def check_update(new, installed):
    """new/installed: (App-ID, versionCode, Zertifikate)."""
    if new[0] != installed[0]:
        raise UpdateError(f"Andere App-ID: {installed[0]} ist installiert, die APK hat {new[0]}")
    if new[2] != installed[2]:
        raise UpdateError("Andere Signatur als die installierte App. Mit dem ursprünglichen "
                          "Schlüssel signieren, nicht deinstallieren (Daten gingen verloren).")
    if new[1] <= installed[1]:
        raise UpdateError(f"versionCode muss steigen: installiert {installed[1]}, APK {new[1]}")


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("apk", type=Path)
    parser.add_argument("--serial", help="Gerät laut 'adb devices', nötig bei mehreren Geräten")
    parser.add_argument("--first-install", action="store_true",
                        help="erlaubt die Installation, wenn die App noch nicht vorhanden ist")
    args = parser.parse_args()

    package, code = apk_identity(args.apk)
    if package != application_id():
        raise UpdateError(f"APK hat App-ID {package}, erwartet ist {application_id()}")
    certificates = apk_certificates(args.apk)

    adb = tool("adb")
    devices = re.findall(r"^(\S+)\tdevice\b", run(adb, "devices"), re.M)
    if args.serial:
        if args.serial not in devices:
            raise UpdateError(f"Gerät {args.serial} ist nicht verbunden")
        serial = args.serial
    elif len(devices) == 1:
        serial = devices[0]
    else:
        raise UpdateError(f"{len(devices)} Geräte verbunden, bitte --serial angeben: {devices}")

    def shell(*command, check=True):
        return run(adb, "-s", serial, "shell", *command, check=check)

    listed = shell("pm", "list", "packages", package).split()
    old_code = None
    if f"package:{package}" in listed:
        paths = [line[8:].strip() for line in shell("pm", "path", package).splitlines()
                 if line.startswith("package:")]
        base = next((p for p in paths if p.endswith("/base.apk")), None)
        if not base:
            raise UpdateError("Installierte APK nicht gefunden")
        with tempfile.TemporaryDirectory() as folder:
            copy = Path(folder) / "installed.apk"
            run(adb, "-s", serial, "pull", base, str(copy))
            old = (*apk_identity(copy), apk_certificates(copy))
        check_update((package, code, certificates), old)
        old_code = old[1]
    elif not args.first_install:
        raise UpdateError(f"{package} ist auf {serial} nicht installiert. "
                          "Für die erste Installation --first-install angeben.")

    run(adb, "-s", serial, "install", "-r", str(args.apk))
    found = re.search(r"versionCode=(\d+)", shell("dumpsys", "package", package))
    if not found or int(found.group(1)) != code:
        raise UpdateError("Die neue Version ist nach der Installation nicht aktiv")
    print(f"OK: {package} auf {serial}: "
          + (f"Update {old_code} -> {code}, Daten behalten" if old_code is not None
             else f"erste Installation, versionCode {code}"))


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        main()
    except UpdateError as error:
        sys.exit(f"ABBRUCH, nichts deinstalliert: {error}")
