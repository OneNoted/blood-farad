#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=build/site
rm -rf "$out"
mkdir -p "$out/lab"

blood build -o build/farad
blood build farad.wasm --target wasm32-unknown-unknown --emit cdylib --opt z -o build/farad.wasm
cp build/farad.wasm wasm/farad.js site/*.js site/style.css site/lettering.woff2 site/*.svg site/*.png site/*.webp site/sitemap.xml "$out"

parts=$(mktemp -d)
trap 'rm -rf "$parts"' EXIT
farad=$PWD/build/farad
show() {
    name=$1
    lines=$2
    shift 2
    {
        printf '<b>farad %s' "$1"
        for word in "$@"; do
            [ "$word" = "$1" ] || case $word in *\(*) printf " '%s'" "$word" ;; *) printf ' %s' "$word" ;; esac
        done
        printf '</b>\n'
        (cd examples && "$farad" "$@") > "$parts/answer"
        sed "$lines" "$parts/answer" | sed 's/&/\&amp;/g; s/</\&lt;/g'
    } > "$parts/$name"
}
show design '2,7!d' design bias.cir bias.design --top 1
show port '' port thermistor.cir sense ref 100k
show fit '3,6!d' fit lowpass.cir lowpass.csv C1 40n 200n
show noise '1d' noise receiver.cir 10 20k 161 'v(out)' --input Isense
show tolerance '1,6!d' tolerance bridge.cir bridge.tol 'v(sense,ref)'
rm "$parts/answer"

size=$(gzip -9 < build/farad.wasm | wc -c)
set -- -e "s/{{size}}/$(((size + 5000) / 10000 * 10))/"
for part in "$parts"/*; do
    name=$(basename "$part")
    set -- "$@" -e "/^{{$name}}\$/{" -e "r $part" -e d -e "}"
done
sed "$@" site/index.html > "$out/index.html"
if grep '{{' "$out/index.html"; then exit 1; fi

build/farad scope examples/lab.scope "$parts/lab.html"
sed -e '/^<title>/{' -e 'r site/lab.html' -e d -e '}' \
    -e "s|img-src data:|img-src 'self' data:|" \
    -e 's|<div class="actions">|<a class="about" href="../">What is this?</a><div class="actions">|' "$parts/lab.html" > "$out/lab/index.html"
chmod -R a+rX "$out"
