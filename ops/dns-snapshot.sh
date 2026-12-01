#!/bin/sh
# Capture a public DNS snapshot of fendoraworld.com for before/after comparison.
# Read-only: performs DNS queries only.  Run before and after any DNS change:
#   ops/dns-snapshot.sh > dns-before.txt
#   ops/dns-snapshot.sh @<cloudflare-assigned-ns> > dns-cloudflare.txt   # query the new zone directly
#   diff dns-before.txt dns-cloudflare.txt
# Any difference other than NS/SOA must be explained before nameservers change.
set -eu
server="${1:-}"
domain="${DNS_DOMAIN:-fendoraworld.com}"
command -v dig >/dev/null 2>&1 || { echo "dig is required (bind-utils / dnsutils)." >&2; exit 2; }
q() { dig +noall +answer +nottlid ${server:+"$server"} "$2" "$1" | sed 's/[[:space:]]\{1,\}/ /g' | sort; }

for type in NS SOA A AAAA MX TXT CAA; do q "$type" "$domain"; done
# Known and commonly used names.  Extend with every host in the Namecheap
# "Advanced DNS" export; DNS does not allow listing a zone publicly.
for name in www _dmarc mail email api admin pilot staging shop vendor \
            brevo1._domainkey brevo2._domainkey mail._domainkey default._domainkey \
            _domainkey em autodiscover; do
  for type in CNAME A AAAA TXT MX; do q "$type" "$name.$domain"; done
done
