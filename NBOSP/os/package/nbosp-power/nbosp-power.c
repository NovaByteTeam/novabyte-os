#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <unistd.h>

/*
 * nbosp-power — setuid power/recovery helper for NovaByte OS.
 *
 * Actions:
 *   restart   — reboot now (plain restart).
 *   poweroff  — power down now.
 *   recovery  — enter the recovery environment on next boot, or NOW:
 *               1. write the one-shot request file S99nbosp consumes at boot;
 *               2. reboot so the next boot lands in recovery — but ONLY when
 *                  the root filesystem persists (installed systems);
 *               3. on a live (initramfs/RAM) boot the file cannot survive the
 *                  reboot — the request was silently wiped and every "Boot
 *                  to Recovery" degenerated into a plain restart — so run
 *                  /usr/sbin/nbosp-recovery on VT1 immediately instead, then
 *                  restart once it exits.
 */

#define REQUEST_FILE "/home/nbosp/.config/novabyte/recovery-request"
#define RECOVERY_BIN "/usr/sbin/nbosp-recovery"

static int is_ram_root(void)
{
        /* A live NovaByte ISO boots with the full rootfs as an initramfs and no
         * root= kernel parameter. An installed system always has root= (or
         * rootfstype/zImage shell handover) — absence means the root filesystem
         * is the in-memory initramfs and nothing written under /home can survive
         * a reboot. */
        FILE *cmdline = fopen("/proc/cmdline", "r");
        char line[2048];
        int found_root = 0;

        if (!cmdline)
                return 0; /* unreadable: assume persistent, keep old behavior */
        line[0] = '\0';
        if (fgets(line, sizeof(line), cmdline)) {
                if (strstr(line, "root=") || strstr(line, "rootfstype="))
                        found_root = 1;
        }
        fclose(cmdline);
        return !found_root;
}

static int write_request_file(void)
{
        /* The JS caller creates these as the nbosp user; recreate as root in
         * case this call races a missing profile dir (mkdir fails harmlessly
         * when the path already exists). */
        mkdir("/home/nbosp/.config", 0755);
        mkdir("/home/nbosp/.config/novabyte", 0755);

        /* SECURITY (2026-12-21 audit, finding H3): every path component is
         * nbosp-owned, so a pre-planted symlink at REQUEST_FILE made this
         * setuid helper truncate an arbitrary root-owned file. Exclusive,
         * no-follow create only; a leftover regular root-owned file is
         * removed and recreated, anything else (symlink, wrong owner) is
         * refused. */
        int fd = open(REQUEST_FILE, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0600);
        if (fd < 0) {
                struct stat st;
                if (errno != EEXIST || lstat(REQUEST_FILE, &st) != 0)
                        return -1;
                if (S_ISLNK(st.st_mode) || st.st_uid != 0)
                        return -1;
                if (unlink(REQUEST_FILE) != 0)
                        return -1;
                fd = open(REQUEST_FILE, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0600);
                if (fd < 0)
                        return -1;
        }
        if (write(fd, "manual\n", 7) != 7) {
                close(fd);
                return -1;
        }
        close(fd);
        return 0;
}

int main(int argc, char **argv)
{
        int command;

        if (geteuid() != 0) {
                fprintf(stderr, "nbosp-power must be installed as a root-owned setuid binary\n");
                return 1;
        }
        if (argc != 2) {
                fprintf(stderr, "Usage: nbosp-power {restart|poweroff|recovery}\n");
                return 2;
        }
        if (strcmp(argv[1], "restart") == 0) {
                command = RB_AUTOBOOT;
        } else if (strcmp(argv[1], "poweroff") == 0) {
                command = RB_POWER_OFF;
        } else if (strcmp(argv[1], "recovery") == 0) {
                /* Persist the one-shot request where S99nbosp reads it (root-owned
                 * write; the JS side writes it too, but not as this user). */
                if (write_request_file() != 0)
                        fprintf(stderr, "Could not write the recovery request file: %s\n", strerror(errno));

                if (is_ram_root()) {
                        /* Live session: the request file dies with this RAM root at
                         * reboot, so entering the recovery environment NOW (VT1, exactly
                         * as S99nbosp launches it at boot) is the only path that can
                         * reach it at all. Reboot afterwards so the kiosk comes back. */
                        sync();
                        if (system("/usr/bin/openvt -f -s -w -c 1 -- " RECOVERY_BIN) == -1)
                                fprintf(stderr, "Could not start the recovery environment\n");
                        command = RB_AUTOBOOT;
                } else {
                        /* Installed system: the request file persists, and the next boot
                         * consumes it and enters recovery instead of the kiosk. */
                        command = RB_AUTOBOOT;
                }
        } else {
                fprintf(stderr, "Unsupported power action\n");
                return 2;
        }

        sync();
        if (reboot(command) == -1) {
                fprintf(stderr, "Power action failed: %s\n", strerror(errno));
                return 1;
        }
        return 0;
}
