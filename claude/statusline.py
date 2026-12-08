#!/usr/bin/env python3
"""Claude Code status line.

Left: model, effort, directory and branch. Right: context, prompt cache time
left, plan usage and estimated cost. Reads the session JSON on stdin.
"""

import json
import os
import re
import subprocess
import sys
import time

DIM, RED, YELLOW, MAGENTA, CYAN, WHITE = 2, 31, 33, 35, 36, 37
DEFAULT_WINDOW = 400_000  # default auto-compact window


def paint(text, code):
    return f"\033[{code}m{text}\033[0m"


def width(text):
    return len(re.sub(r"\033\[[0-9;]*m", "", text))


def joined(parts):
    return paint(" | ", DIM).join(part for part in parts if part)


def rounded(value):
    """Round half up (round() rounds half to even)."""
    return int(value + 0.5)


def level(text, used):
    """White below 50 percent used, yellow below 80, red from there."""
    return paint(text, RED if used >= 80 else YELLOW if used >= 50 else WHITE)


def percent(used):
    used = int(used)
    return level(f"{used}%", used)


def tokens(count):
    if count >= 1_000_000:
        return f"{rounded(count / 100_000) / 10:g}M"
    return f"{rounded(count / 1000)}k"


def git_branch(directory):
    try:
        return subprocess.run(
            ["git", "-C", directory or ".", "branch", "--show-current"],
            capture_output=True,
            text=True,
        ).stdout.strip()
    except OSError:
        return ""


def window_size(context):
    """Size of the auto-compact window, which used_percentage is relative to.

    It is not reported, so assume the default unless the token count says
    otherwise.
    """
    default = min(context.get("context_window_size") or DEFAULT_WINDOW, DEFAULT_WINDOW)
    used = context["used_percentage"]
    count = context.get("total_input_tokens")
    if used < 10 or count is None:
        return default
    estimate = count * 100 / used
    if abs(estimate - default) < default * 0.15:
        return default
    return rounded(estimate / 10_000) * 10_000


def context_part(context, cells):
    if context.get("used_percentage") is None:
        return ""
    used = int(context["used_percentage"])
    filled = min(rounded(used * cells / 100), cells)
    bar = level("█" * filled + "░" * (cells - filled), used)
    return f"{bar} {percent(used)}" + paint(f"/{tokens(window_size(context))}", DIM)


def cache_part(cache, labels):
    """Time until the cached prompt expires, colored by the share of the TTL gone."""
    if not cache or cache.get("caching_observed") is False:
        return ""
    ttl = 3600 if cache.get("ttl") == "1h" else 300
    left = int((cache.get("expires_at") or 0) - time.time())
    if left <= 0:
        return paint("cache cold" if labels else "cold", RED)
    remaining = f"{left}s" if left < 60 else f"{left // 60}m"
    label = "cache " if labels else ""
    return label + level(remaining, 100 - left * 100 / ttl) + paint(f"/{cache.get('ttl')}", DIM)


def usage_part(limits, labels):
    parts = []
    for key, name in (("five_hour", "5h"), ("seven_day", "7d")):
        used = (limits.get(key) or {}).get("used_percentage")
        if used is not None:
            parts.append(f"{name} {percent(used)}" if labels else percent(used))
    return " ".join(parts)


def cost_part(cost):
    """Session cost estimated by Claude Code at API prices."""
    usd = cost.get("total_cost_usd")
    return "" if usd is None else paint(f"${usd:.2f}", WHITE)


def main():
    data = json.load(sys.stdin)
    directory = (data.get("workspace") or {}).get("current_dir") or data.get("cwd") or ""
    model = (data.get("model") or {}).get("display_name")
    effort = (data.get("effort") or {}).get("level")
    branch = git_branch(directory)

    left = joined(
        [
            " ".join(filter(None, [model and paint(model, CYAN), effort])),
            " ".join(
                filter(None, [os.path.basename(directory), branch and paint(branch, MAGENTA)])
            ),
        ]
    )

    def right_side(compact):
        return joined(
            [
                context_part(data.get("context_window") or {}, cells=5 if compact else 10),
                cache_part(data.get("prompt_cache"), labels=not compact),
                usage_part(data.get("rate_limits") or {}, labels=not compact),
                cost_part(data.get("cost") or {}),
            ]
        )

    columns = int(os.environ.get("COLUMNS") or 0)
    # Claude Code keeps 4 columns for its own spacing
    room = columns - 4
    right = right_side(compact=False)
    # drop labels and shorten the bar when even a line of its own is too short
    if columns and width(right) > room:
        right = right_side(compact=True)
    gap = room - width(left) - width(right)
    if not right:
        print(left)
    elif not columns:
        print(joined([left, right]))
    elif gap >= 1:
        print(left + " " * gap + right)
    else:
        # too narrow for one line
        print(left)
        print(right)


if __name__ == "__main__":
    main()
