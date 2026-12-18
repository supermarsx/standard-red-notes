#!/usr/bin/env python3
"""Categorize a normal-entry Android launch on a fresh diagnostic emulator."""
import json
import os
import re
import subprocess
import sys
import time

PACKAGE = "com.standardnotes.dev"
BRANCH = "refs/heads/diagnostics/mobile-index-launch"
COMPONENT = re.compile(r"([a-zA-Z0-9._]+)/[a-zA-Z0-9_.$]+")


def raw(*args, timeout=16):
    result = subprocess.run(["adb", *args], capture_output=True, timeout=timeout, check=False)
    return result.returncode, result.stdout.decode(errors="replace")


def category(value, home):
    if not value:
        return "unknown"
    if value == PACKAGE:
        return "app"
    if value == home or value in {"com.android.launcher3", "com.google.android.apps.nexuslauncher"}:
        return "home"
    if value.endswith(".permissioncontroller") or value == "com.android.packageinstaller":
        return "system-permission"
    if value in {"android", "com.android.systemui", "com.android.settings", "com.google.android.setupwizard"}:
        return "system"
    return "other"


def owner(text, field):
    for line in text.splitlines():
        if field in line:
            match = COMPONENT.search(line)
            if match:
                return match.group(1)
    return None


def launched_summary(code, text):
    fields = dict(re.findall(r"(?m)^(Status|LaunchState|Activity|TotalTime|WaitTime):\s*(.*?)\s*$", text))
    status = fields.get("Status", "").lower()
    state = fields.get("LaunchState", "").lower()
    return {
        "command_ok": code == 0,
        "status": status if status in {"ok", "timeout"} else "unknown-or-error",
        "state": state if state in {"cold", "warm", "hot"} else "unknown",
        "target_activity_reported": fields.get("Activity", "").startswith(PACKAGE + "/"),
        "total_ms": int(fields["TotalTime"]) if fields.get("TotalTime", "").isdigit() else None,
        "wait_ms": int(fields["WaitTime"]) if fields.get("WaitTime", "").isdigit() else None,
    }


def log_summary(log, observed):
    quoted = re.escape(PACKAGE)
    born = set(re.findall(rf"Start proc (\d+):{quoted}/", log))
    died = set(re.findall(rf"Process {quoted} \(pid (\d+)\) has died", log))
    # Bind errors to this exact app's process identity. Do not retain or print text.
    runtime = set(re.findall(rf"Process: {quoted}, PID: (\d+)", log))
    related = observed | born | died | runtime
    native = bool(set(re.findall(r"Fatal signal \d+.*?\bpid (\d+)\b", log)) & related)
    java = bool(runtime)  # AndroidRuntime Process/PID is present only in this filtered log stream.
    return {
        "app_start_seen_in_log": bool(born),
        "app_death_seen_in_log": bool(died),
        "java_crash": java,
        "native_signal": native,
    }


def main(component):
    if (os.environ.get("ANDROID_SERIAL") != "emulator-5554"
            or os.environ.get("GITHUB_REF") != BRANCH
            or not component.startswith(PACKAGE + "/")):
        raise RuntimeError("Requires the disposable branch emulator")
    _, home_result = raw("shell", "cmd", "package", "resolve-activity", "--brief", "-a",
                         "android.intent.action.MAIN", "-c", "android.intent.category.HOME")
    home_match = COMPONENT.search(home_result)
    home = home_match.group(1) if home_match else None
    if raw("shell", "am", "force-stop", PACKAGE)[0] or raw("logcat", "-b", "all", "-c")[0]:
        raise RuntimeError("Could not establish fresh launch observation")
    code, text = raw("shell", "am", "start", "-W", "-n", component, timeout=35)
    start = launched_summary(code, text)
    print("Android launch result:", json.dumps(start), flush=True)

    observed = set()
    states = []
    disappear = False
    for _ in range(10):
        _, pids = raw("shell", "pidof", PACKAGE)
        current = set(pids.split()) if re.fullmatch(r"(?:\s*\d+)*\s*", pids) else set()
        if observed and not current:
            disappear = True
        observed.update(current)
        _, activity = raw("shell", "dumpsys", "activity", "activities")
        _, window = raw("shell", "dumpsys", "window")
        resumed = owner(activity, "topResumedActivity") or owner(activity, "mResumedActivity")
        state = (category(owner(window, "mCurrentFocus"), home), category(resumed, home), bool(current))
        if not states or states[-1] != state:
            states.append(state)
        time.sleep(2)

    log_code, logs = raw(
        "logcat", "-d", "-b", "main", "-b", "system", "-b", "crash", "-v", "brief",
        "ActivityManager:I", "ActivityTaskManager:I", "AndroidRuntime:E", "libc:F", "*:S",
    )
    crash = log_summary(logs, observed)
    print("Android foreground transitions (focus, resumed, app PID present):", json.dumps(states))
    print("Android app process evidence:", json.dumps({"pid_disappeared": disappear, "log_read_ok": log_code == 0, **crash}))


def self_test():
    assert category("com.android.permissioncontroller", None) == "system-permission"
    assert category("com.test.launcher", "com.test.launcher") == "home"
    assert category(PACKAGE, None) == "app"
    assert owner("mCurrentFocus=Window{abc u0 com.standardnotes.dev/.MainActivity}", "mCurrentFocus") == PACKAGE
    assert launched_summary(0, "Status: ok\nLaunchState: COLD\nWaitTime: 320")["wait_ms"] == 320
    assert log_summary("Start proc 7:com.standardnotes.dev/u0a1\n"
                       "FATAL EXCEPTION\nProcess: com.standardnotes.dev, PID: 7\n"
                       "Process com.standardnotes.dev (pid 7) has died", set()) == {
        "app_start_seen_in_log": True, "app_death_seen_in_log": True,
        "java_crash": True, "native_signal": False,
    }
    assert not log_summary("FATAL EXCEPTION\nProcess: other.app, PID: 7", {"8"})["java_crash"]
    print("Synthetic parser checks passed")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2:
            raise RuntimeError("Supply the resolved emulator launch component or --self-test")
        if sys.argv[1] == "--self-test":
            self_test()
        else:
            main(sys.argv[1])
    except (RuntimeError, subprocess.TimeoutExpired) as error:
        raise SystemExit(str(error) if isinstance(error, RuntimeError) else "ADB timeout") from None
