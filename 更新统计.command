#!/bin/zsh
set -e
cd "$(dirname "$0")"
if [[ -x /opt/anaconda3/bin/python3 ]]; then
  /opt/anaconda3/bin/python3 build.py
else
  python3 build.py
fi
open index.html
