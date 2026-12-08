function myip --description 'Print public IP address (STUN, HTTPS fallback)'
    argparse h/help 4/ipv4 6/ipv6 -- $argv; or return 2

    if set -q _flag_help
        echo 'Usage: myip [-4|--ipv4] [-6|--ipv6] [-h|--help]

Print public IP address(es). Queries Cloudflare/Google STUN over UDP,
falling back to Cloudflare HTTPS when UDP is blocked.

Options:
  -4, --ipv4   IPv4 only
  -6, --ipv6   IPv6 only
  -h, --help   Show this help

With no option, prints both IPv4 and IPv6 (whichever is available).
Exits 1 if no address could be determined.'
        return 0
    end

    if set -q argv[1]
        echo "myip: unexpected argument: $argv[1]" >&2
        return 2
    end

    set -l families 4 6
    if set -q _flag_4; and not set -q _flag_6
        set families 4
    else if set -q _flag_6; and not set -q _flag_4
        set families 6
    end

    set -l found 0
    for fam in $families
        set -l ip (__myip_stun $fam; or __myip_https $fam)
        if test -n "$ip"
            echo $ip
            set found 1
        end
    end
    test $found -eq 1
end

# STUN Binding Request (RFC 5389) over UDP
function __myip_stun --argument-names fam
    python3 -I -c '
import os, socket, struct, sys
fam = socket.AF_INET6 if sys.argv[1] == "6" else socket.AF_INET
MAGIC = 0x2112A442
for host, port in (("stun.cloudflare.com", 3478), ("stun.l.google.com", 19302)):
    try:
        addr = socket.getaddrinfo(host, port, fam, socket.SOCK_DGRAM)[0][4]
        tid = os.urandom(12)
        with socket.socket(fam, socket.SOCK_DGRAM) as s:
            s.settimeout(1)
            s.sendto(struct.pack("!HHI", 1, 0, MAGIC) + tid, addr)
            data = s.recv(2048)
    except OSError:
        continue
    if len(data) < 20 or data[8:20] != tid:
        continue
    i = 20
    while i + 4 <= len(data):
        atype, alen = struct.unpack_from("!HH", data, i)
        v = data[i + 4:i + 4 + alen]
        i += 4 + alen + (-alen % 4)
        if atype not in (0x0020, 0x0001) or len(v) < 8:
            continue
        raw = v[4:]
        if atype == 0x0020:
            key = struct.pack("!I", MAGIC) + tid
            raw = bytes(b ^ key[n] for n, b in enumerate(raw))
        af = socket.AF_INET if v[1] == 1 else socket.AF_INET6
        print(socket.inet_ntop(af, raw))
        sys.exit(0)
sys.exit(1)
' $fam 2>/dev/null
end

# HTTPS fallback (TCP) for networks that block UDP
function __myip_https --argument-names fam
    set -l literal https://1.1.1.1/cdn-cgi/trace
    test $fam = 6; and set literal 'https://[2606:4700:4700::1111]/cdn-cgi/trace'
    for url in https://cloudflare.com/cdn-cgi/trace $literal
        set -l ip (curl -$fam -gfsS --max-time 3 $url 2>/dev/null | string replace -rf '^ip=' '')
        and test -n "$ip"
        and echo $ip
        and return 0
    end
    return 1
end
