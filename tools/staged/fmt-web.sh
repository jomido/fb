#!/bin/sh
# vp staged hands over absolute paths; format them in web/, with web's own config.
# Generated files are ignored there, so a commit of only those matches nothing: not an error.
cd "$(dirname "$0")/../../web" && exec vp fmt --no-error-on-unmatched-pattern "$@"
