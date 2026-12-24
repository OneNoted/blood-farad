#!/bin/sh
set -eu
cd "$(dirname "$0")"
printf 'namespace farad.cli\n\npub const PAGE: str = r###"'
awk '
function paste(file,   line) { while ((getline line < file) > 0) print line; close(file) }
/\{\{SCOPE_STYLE\}\}/ { print "<style>"; paste("scope.css"); print "</style>"; next }
/\{\{SCOPE_PLOT\}\}/ { print "<script>"; paste("plot.js"); print "</script>"; next }
/\{\{SCOPE_SCRIPT\}\}/ { print "<script>"; paste("scope.js"); print "</script>"; next }
{ print }
' scope.html
printf '"###\n'
