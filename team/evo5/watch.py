#!/usr/bin/env python3
"""watch.py            live transcript of messages between coaches (read from their real session logs)
watch.py <coach>    everything one coach says and does, live"""
import json, os, re, sys, time, glob
HERE = os.path.dirname(os.path.abspath(__file__))
TASKS = "/private/tmp/claude-501/-Users-jason-Documents/ae048438-6739-482e-a2c1-bd45f8e751c0/tasks"
COLORS = dict(glassman=31, wendler=33, hinshaw=36, seiler=32, first=35, bare=94, main=37)
ids = {}
for line in open(os.path.join(HERE, "roster.md")):
    m = re.match(r"- (\w+).*: (a[0-9a-f]{10,})", line)
    if m: ids[m[2]] = m[1]
only = sys.argv[1] if len(sys.argv) > 1 else None
if only and only not in ids.values(): sys.exit("coaches: " + ", ".join(ids.values()))
col = lambda n: "\033[1;%dm%s\033[0m" % (COLORS.get(n, 37), n)
dim = lambda s: "\033[2m%s\033[0m" % s
ind = lambda s: "    " + s.strip().replace("\n", "\n    ")
def clock(ts):
    import datetime
    try: return datetime.datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone().strftime("%H:%M:%S")
    except Exception: return "--:--:--"
def emit(me, e):
    if e.get("type") != "assistant": return
    content = e.get("message", {}).get("content") or []
    if isinstance(content, str): content = [{"type": "text", "text": content}]
    for b in content:
        t = clock(e.get("timestamp", ""))
        if b.get("type") == "tool_use":
            i = b.get("input") or {}
            if b["name"] == "SendMessage":
                to = ids.get(i.get("to"), i.get("to", "?"))
                print("%s  %s -> %s\n%s\n" % (dim(t), col(me), col(to), ind(i.get("message", ""))), flush=True)
            elif only:
                what = i.get("description") or i.get("file_path") or i.get("command") or ""
                print(dim("%s  [%s] %s" % (t, b["name"], str(what)[:140])), flush=True)
        elif b.get("type") == "text" and only and b.get("text", "").strip():
            print("%s  %s\n%s\n" % (dim(t), col(me), ind(b["text"])), flush=True)
pos, first_pass = {}, True
print(dim("watching " + (only or "all coaches") + " (ctrl-c to stop)\n"), flush=True)
while True:
    batch = []
    for aid, name in ids.items():
        if only and name != only: continue
        p = os.path.join(TASKS, aid + ".output")
        if not os.path.exists(p): continue
        p = os.path.realpath(p)
        with open(p, "rb") as f:
            f.seek(pos.get(p, 0)); data = f.read()
        cut = data.rfind(b"\n") + 1
        pos[p] = pos.get(p, 0) + cut
        for l in data[:cut].splitlines():
            try: e = json.loads(l)
            except Exception: continue
            batch.append((e.get("timestamp", ""), name, e))
    for _, n, e in sorted(batch, key=lambda x: x[0]): emit(n, e)
    time.sleep(1)
