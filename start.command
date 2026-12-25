#!/bin/sh
# Double-click in Finder to start the flower dictionary.
cd "$(dirname "$0")" && exec python3 server.py
