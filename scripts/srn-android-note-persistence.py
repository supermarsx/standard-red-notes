#!/usr/bin/env python3
"""Exercise local note-title persistence in the disposable Android preview."""
import os
import re
import secrets
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.standardnotes.dev"
XML = "/data/local/tmp/srn-note-ui.xml"
ADD_LABEL = re.compile(r"Create a new note in the selected topic(?:\s*\([^)]*\))?")
BOUNDS = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")


def adb(*args, timeout=16):
    result = subprocess.run(
        ["adb", *args], capture_output=True, timeout=timeout, check=False,
    )
    if result.returncode:
        # Never log UI XML, entered values or raw ADB output.
        raise RuntimeError(f"ADB {args[0]} returned {result.returncode}")
    return result.stdout


def snapshot():
    adb("shell", "uiautomator", "dump", XML, timeout=12)
    return ET.fromstring(adb("exec-out", "cat", XML, timeout=5))


def nodes(root):
    return [n for n in root.iter("node") if n.get("package") == PACKAGE]


def labels(node):
    return [node.get(k, "").strip() for k in ("text", "content-desc")]


def unique(matches):
    return matches[0] if len(matches) == 1 else None


def add_button(root):
    return unique([
        n for n in nodes(root)
        if n.get("clickable") == "true" and any(ADD_LABEL.fullmatch(v) for v in labels(n))
    ])


def is_title(node):
    return (node.get("class") == "android.widget.EditText"
            and re.split(r"[:/]", node.get("resource-id", ""))[-1] == "note-title-editor")


def title_editor(root):
    return unique([n for n in nodes(root) if is_title(n) and n.get("enabled") == "true"])


def restored_target(root, marker):
    parents = {child: parent for parent in root.iter() for child in parent}
    targets = set()
    for n in nodes(root):
        if marker not in labels(n):
            continue
        if is_title(n):
            targets.add(("editor", n))
            continue
        current = n
        while current is not None and current.get("package") == PACKAGE:
            if current.get("class") == "android.widget.EditText":
                break
            if (current.get("clickable") == "true"
                    and current.get("class") == "android.widget.Button"):
                targets.add(("list", current))
                break
            current = parents.get(current)
    return unique(list(targets))


def ui_summary(root):
    app = nodes(root)
    values = {value.casefold() for n in app for value in labels(n) if value}
    return {
        "app_nodes": len(app),
        "other_nodes": sum(1 for n in root.iter("node") if n.get("package") != PACKAGE),
        "webview_nodes": sum(n.get("class") == "android.webkit.WebView" for n in app),
        "button_nodes": sum(n.get("class") == "android.widget.Button" for n in app),
        "editor_nodes": sum(is_title(n) for n in app),
        "create_label_nodes": sum(any(ADD_LABEL.fullmatch(v) for v in labels(n)) for n in app),
        "clickable_create_label_nodes": sum(
            n.get("clickable") == "true" and any(ADD_LABEL.fullmatch(v) for v in labels(n)) for n in app
        ),
        "sign_in_hint": bool(values & {"sign in", "log in", "create account", "sign in to your account"}),
        "welcome_hint": bool(values & {"welcome", "get started", "welcome to standard notes"}),
        "loading_hint": bool(values & {"loading", "loading...", "loading…"}),
        "error_hint": bool(values & {"something went wrong", "web page not available", "error", "retry"}),
    }


def readiness(root):
    activity = adb("shell", "dumpsys", "activity", "activities").decode(errors="replace")
    window = adb("shell", "dumpsys", "window", "windows").decode(errors="replace")
    power = adb("shell", "dumpsys", "power").decode(errors="replace")
    policy = adb("shell", "dumpsys", "window", "policy").decode(errors="replace")
    package = re.escape(PACKAGE)
    resumed = bool(re.search(rf"(?m)^[^\n]*(?:topResumedActivity|mResumedActivity)[^\n]*\b{package}/", activity))
    focused = bool(re.search(rf"(?m)^\s*mCurrentFocus=[^\n]*\b{package}/", window))
    awake = bool(re.search(r"\bmWakefulness=Awake\b", power))
    keyguard = re.findall(r"(?mi)\b(?:mShowingLockscreen|mKeyguardShowing|isStatusBarKeyguard|showing)=(true|false)\b", policy)
    unlocked = "false" in [value.lower() for value in keyguard] and "true" not in [
        value.lower() for value in keyguard
    ]
    return {
        "resumed": resumed,
        "focused": focused,
        "awake": awake,
        "keyguard_observed": bool(keyguard),
        "unlocked": unlocked,
        "app_owned_ui": bool(nodes(root)),
    }


def ready_summary(root):
    checks = readiness(root)
    return checks if all(checks.values()) else None


def wait_ready():
    checks = wait("awake, unlocked, resumed app with app-owned hierarchy", ready_summary)
    print("Android UI readiness:", checks, flush=True)


def wait(label, selector, seconds=100):
    last_root = None
    failed_dumps = 0
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            last_root = snapshot()
            candidate = selector(last_root)
            if candidate is not None:
                return candidate
        except (RuntimeError, subprocess.TimeoutExpired, ET.ParseError):
            failed_dumps += 1
        time.sleep(1)
    summary = ui_summary(last_root) if last_root is not None else {}
    checks = {}
    if last_root is not None:
        try:
            checks = readiness(last_root)
        except (RuntimeError, subprocess.TimeoutExpired):
            pass
    print("Android UI diagnostic:", {"failed_dumps": failed_dumps, **checks, **summary}, file=sys.stderr)
    raise RuntimeError(f"Accessible UI never showed: {label}")


def tap(node):
    if ready_summary(snapshot()) is None:
        raise RuntimeError("App no longer owns the foreground; refusing input")
    match = BOUNDS.fullmatch(node.get("bounds", ""))
    if not match:
        raise RuntimeError("Selector did not supply visible bounds")
    left, top, right, bottom = map(int, match.groups())
    if left >= right or top >= bottom:
        raise RuntimeError("Selector bounds are empty")
    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))


def main(component):
    # This command can stop only the intended test package on the fresh CI emulator.
    if (os.environ.get("ANDROID_SERIAL") != "emulator-5554"
            or os.environ.get("GITHUB_REF") != "refs/heads/diagnostics/mobile-index-normal-ui"
            or not component.startswith(PACKAGE + "/")):
        raise RuntimeError("Persistence smoke requires the disposable diagnostics emulator")
    marker = "SRNPersist" + secrets.token_hex(8)
    wait_ready()
    add = wait("new note button", add_button)
    if any(marker in labels(n) for n in nodes(snapshot())):
        raise RuntimeError("Synthetic title already exists")
    tap(add)
    editor = wait("note-title-editor", title_editor)
    tap(editor)
    wait("focused note-title-editor", lambda root: (
        root_title if (root_title := title_editor(root)) is not None
        and root_title.get("focused") == "true" else None
    ))
    if ready_summary(snapshot()) is None:
        raise RuntimeError("App no longer owns the foreground; refusing text input")
    adb("shell", "input", "keycombination", "113", "29")  # Control+A in the verified title field.
    adb("shell", "input", "text", marker)
    def matching_title(root):
        editor = title_editor(root)
        return editor if editor is not None and marker in labels(editor) else None

    wait("edited title in the note editor", matching_title)
    # The title save is asynchronous; test a settled edit, not a crash-during-write guarantee.
    time.sleep(4)
    adb("shell", "am", "force-stop", PACKAGE)
    stopped = subprocess.run(
        ["adb", "shell", "pidof", PACKAGE], capture_output=True, timeout=12, check=False,
    )
    if stopped.returncode != 1 or stopped.stdout.strip() or stopped.stderr.strip():
        raise RuntimeError("Could not verify the old app process stopped")
    result = adb("shell", "am", "start", "-W", "-n", component)
    if b"Status: ok" not in result.splitlines():
        raise RuntimeError("Android did not report a successful relaunch")
    wait_ready()
    kind, node = wait("persisted note title after cold relaunch", lambda root: restored_target(root, marker))
    if kind == "list":
        tap(node)
    wait("persisted title in reopened note editor", matching_title)
    print("Android local note title survived force-stop and relaunch")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2:
            raise RuntimeError("Supply the resolved Android launch component")
        main(sys.argv[1])
    except (RuntimeError, subprocess.TimeoutExpired, ET.ParseError) as error:
        raise SystemExit(str(error) if isinstance(error, RuntimeError) else type(error).__name__) from None
