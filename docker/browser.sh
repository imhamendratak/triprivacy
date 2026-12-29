#!/bin/sh
# The scanner opens websites we do not control. Run its browser as a user that cannot read the
# server's files, memory or environment, where the database password lives.
for a in "$@"; do case "$a" in --user-data-dir=*) chown -R scanner "${a#--user-data-dir=}" ;; esac; done
exec setpriv --reuid=scanner --regid=scanner --clear-groups --no-new-privs /usr/local/bin/chromium-real "$@"
