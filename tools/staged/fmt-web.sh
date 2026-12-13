#!/bin/sh
# vp staged hands over absolute paths; format them in web/, with web's own config.
cd "$(dirname "$0")/../../web" && exec vp fmt "$@"
