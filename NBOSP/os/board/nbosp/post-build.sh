#!/bin/sh
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

# NM connection files must be owner-only readable or NM ignores them
chmod 600 "${TARGET_DIR}/etc/NetworkManager/system-connections/"*.nmconnection 2>/dev/null || true

# Nothing mounts a tmpfs on /tmp (custom inittab, no fstab), so it stays a plain
# initramfs dir. Without the sticky world-writable bit the kiosk user can't
# bind its dbus session socket there and the session restart-loops.
chmod 1777 "${TARGET_DIR}/tmp"

# dropbear provides the ssh client; do not auto-start an sshd on the kiosk.
rm -f "${TARGET_DIR}/etc/init.d/S50dropbear"
[ -d "${TARGET_DIR}/var/tmp" ] && chmod 1777 "${TARGET_DIR}/var/tmp"
mkdir -p "${TARGET_DIR}/tmp/.X11-unix"
chmod 1777 "${TARGET_DIR}/tmp/.X11-unix"
# S01mounts mounts a tmpfs over /tmp at boot; make sure it's executable even
# when Buildroot reuses a cached target tree.
install -D -m 0755 "${SCRIPT_DIR}/rootfs-overlay/etc/init.d/S01mounts" \
	"${TARGET_DIR}/etc/init.d/S01mounts"
install -D -m 0755 "${SCRIPT_DIR}/rootfs-overlay/etc/init.d/S02fontcache" \
	"${TARGET_DIR}/etc/init.d/S02fontcache"

# The sudo package may replace /etc/sudoers after the rootfs overlay is copied.
# Reinstall both NovaByte policy files after package installation so the
# includedir directive and kiosk rule are always present in the final target.
install -D -m 0440 "${SCRIPT_DIR}/rootfs-overlay/etc/sudoers" \
	"${TARGET_DIR}/etc/sudoers"
install -D -m 0440 "${SCRIPT_DIR}/rootfs-overlay/etc/sudoers.d/nbosp" \
	"${TARGET_DIR}/etc/sudoers.d/nbosp"

# Keep startup files current even when Buildroot reuses a cached target tree.
install -D -m 0644 "${SCRIPT_DIR}/rootfs-overlay/etc/inittab" \
	"${TARGET_DIR}/etc/inittab"
install -D -m 0755 "${SCRIPT_DIR}/rootfs-overlay/etc/init.d/rcS" \
	"${TARGET_DIR}/etc/init.d/rcS"
install -D -m 0755 "${SCRIPT_DIR}/rootfs-overlay/etc/init.d/rcK" \
	"${TARGET_DIR}/etc/init.d/rcK"
sed -i 's/\r$//' \
	"${TARGET_DIR}/etc/inittab" \
	"${TARGET_DIR}/etc/init.d/rcS" \
	"${TARGET_DIR}/etc/init.d/rcK"

# Buildroot builds speech-dispatcher with no usable module and ships every
# AddModule line commented out. Enable the espeak generic module (the module
# config itself comes from the rootfs overlay). Guarded so reused target trees
# don't get the block appended twice.
SPEECHD_CONF="${TARGET_DIR}/etc/speech-dispatcher/speechd.conf"
if [ -f "${SPEECHD_CONF}" ] && ! grep -q 'NBOSP espeak' "${SPEECHD_CONF}"; then
	cat "${SCRIPT_DIR}/speechd-espeak.conf" >> "${SPEECHD_CONF}"
fi
