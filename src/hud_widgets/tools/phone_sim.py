#!/usr/bin/env python3
"""phone_sim.py - stands in for the iPhone: pushes a test drive to HUD Widgets' phone link.

  python3 tools/phone_sim.py --host 172.16.222.97 --port 9871 --code ABC123            # JSON lines, 1/s, a 90 s drive
  python3 tools/phone_sim.py --host ... --code ... --http                                # one HTTP POST per second instead
  python3 tools/phone_sim.py --host ... --code ... --once --limit 60 --speed 58 --cam 350 # a single message
  python3 tools/phone_sim.py --host 127.0.0.1 --port 19871 --code ...                     # through: ssh -L 19871:172.16.222.97:9871 root@<hu>

The code is on the app's page ("Phone link: ... code XXXXXX") or in the app's data/phone-token.txt.
The drive: limit 60 -> 80 -> 50, speed rising to just over each limit (the LIMIT readout turns amber, then red),
a camera that comes in from 1200 m at 60 km/h and passes, then none. Watch the HUD, or the app's log
("phone: first message from ..."). From a Mac on the CarPlay Wi-Fi the head unit is 172.16.222.97; from
anywhere else go through an SSH port-forward (the unit's firewall only lets the Wi-Fi side in on 9871).
"""
import argparse, json, socket, sys, time

def drive(t):
    """The test drive at second t: (limit, speed, cam or None)."""
    if t < 30: limit, speed = 60, min(68, 40 + t)                     # 40 -> 68: amber at 55, red past 60
    elif t < 60: limit, speed = 80, min(84, 60 + (t - 30))            # 60 -> 84
    else: limit, speed = 50, max(45, 70 - (t - 60))                   # slowing into a 50 zone
    cam = None
    if 10 <= t < 40:                                                  # a camera 1200 m out, closing at ~15 m/s
        d = 1200 - (t - 10) * 40
        if d > 0: cam = {"dist": int(d), "limit": 60, "type": "speed"}
    return limit, speed, cam

def message(code, limit, speed, cam, t):
    m = {"t": code, "limit": limit, "speed": round(speed, 1), "heading": 95.0, "lat": 21.0278 + t * 0.00005, "lon": 105.8342 + t * 0.00012, "ts": int(time.time())}
    if cam: m["cam"] = cam
    return m

def send_http(host, port, m, timeout=3):
    body = json.dumps(m).encode()
    req = ("POST /hud HTTP/1.1\r\nHost: %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n" % (host, len(body))).encode() + body
    with socket.create_connection((host, port), timeout=timeout) as s:
        s.sendall(req)
        return s.recv(512).decode(errors="replace").split("\r\n")[0]

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="172.16.222.97"); ap.add_argument("--port", type=int, default=9871); ap.add_argument("--code", required=True)
    ap.add_argument("--http", action="store_true", help="one HTTP POST per message (default: one JSON line per second on one connection)")
    ap.add_argument("--once", action="store_true", help="send one message and exit")
    ap.add_argument("--limit", type=float); ap.add_argument("--speed", type=float); ap.add_argument("--cam", type=float, help="camera distance in m")
    ap.add_argument("--seconds", type=int, default=90)
    a = ap.parse_args()
    code = a.code.strip().upper()
    if a.once:
        m = message(code, a.limit if a.limit is not None else 60, a.speed if a.speed is not None else 58, {"dist": int(a.cam), "limit": a.limit or 60, "type": "speed"} if a.cam else None, 0)
        if a.http: print(send_http(a.host, a.port, m)); return
        with socket.create_connection((a.host, a.port), timeout=3) as s: s.sendall((json.dumps(m) + "\n").encode())
        print("sent", m); return
    if a.http:
        for t in range(a.seconds):
            limit, speed, cam = drive(t)
            try: print(t, send_http(a.host, a.port, message(code, limit, speed, cam, t)), limit, speed, cam)
            except OSError as e: print(t, "error:", e)
            time.sleep(1)
        return
    s = socket.create_connection((a.host, a.port), timeout=5)
    print("connected to %s:%d, streaming %d s" % (a.host, a.port, a.seconds))
    try:
        for t in range(a.seconds):
            limit, speed, cam = drive(t)
            m = message(code, limit, speed, cam, t)
            s.sendall((json.dumps(m) + "\n").encode())
            print(t, "limit", limit, "speed", round(speed), "cam", cam["dist"] if cam else "-")
            time.sleep(1)
    except (BrokenPipeError, ConnectionResetError) as e:
        print("connection closed by the unit:", e, "(wrong code? it drops the connection)"); sys.exit(1)
    finally:
        s.close()

if __name__ == "__main__":
    main()
