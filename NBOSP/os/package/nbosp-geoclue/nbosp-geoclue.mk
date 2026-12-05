NBOSP_GEOCLUE_VERSION = 2.8.2
NBOSP_GEOCLUE_SOURCE = geoclue-$(NBOSP_GEOCLUE_VERSION).tar.gz
NBOSP_GEOCLUE_SITE = https://gitlab.freedesktop.org/geoclue/geoclue/-/archive/$(NBOSP_GEOCLUE_VERSION)
NBOSP_GEOCLUE_LICENSE = GPL-2.0+ LGPL-2.1+
NBOSP_GEOCLUE_LICENSE_FILES = COPYING COPYING.LIB
NBOSP_GEOCLUE_INSTALL_STAGING = YES
NBOSP_GEOCLUE_DEPENDENCIES = host-gettext host-libglib2 host-pkgconf libglib2 json-glib libsoup3
NBOSP_GEOCLUE_CONF_OPTS = \
	-D3g-source=false \
	-Dcdma-source=false \
	-Dcompass=false \
	-Ddbus-srv-user=nbosp \
	-Ddbus-sys-dir=/usr/share/dbus-1/system.d \
	-Ddefault-wifi-url=https://api.beacondb.net/v1/geolocate \
	-Ddemo-agent=false \
	-Denable-backend=true \
	-Dgtk-doc=false \
	-Dintrospection=false \
	-Dip-source=true \
	-Dlibgeoclue=true \
	-Dmodem-gps-source=false \
	-Dnmea-source=false \
	-Dstatic-source=false \
	-Dvapi=false \
	-Dwifi-source=true

define NBOSP_GEOCLUE_BUILD_LOCATION_HELPER
	$(TARGET_CC) $(TARGET_CFLAGS) \
		-I$(STAGING_DIR)/usr/include/libgeoclue-2.0 \
		-I$(STAGING_DIR)/usr/include/glib-2.0 \
		-I$(STAGING_DIR)/usr/lib/glib-2.0/include \
		$(TARGET_LDFLAGS) \
		$(BR2_EXTERNAL_NBOSP_PATH)/package/nbosp-geoclue/nbosp-geolocation.c \
		-L$(STAGING_DIR)/usr/lib \
		-lgeoclue-2 -lgio-2.0 -lgobject-2.0 -lglib-2.0 -lm \
		-o $(@D)/nbosp-geolocation
	$(TARGET_CC) $(TARGET_CFLAGS) \
		-I$(STAGING_DIR)/usr/include/libgeoclue-2.0 \
		-I$(STAGING_DIR)/usr/include/glib-2.0 \
		-I$(STAGING_DIR)/usr/lib/glib-2.0/include \
		$(TARGET_LDFLAGS) \
		$(BR2_EXTERNAL_NBOSP_PATH)/package/nbosp-geoclue/nbosp-geoclue-agent.c \
		-L$(STAGING_DIR)/usr/lib \
		-lgeoclue-2 -lgio-2.0 -lgobject-2.0 -lglib-2.0 \
		-o $(@D)/nbosp-geoclue-agent
endef
NBOSP_GEOCLUE_POST_INSTALL_STAGING_HOOKS += NBOSP_GEOCLUE_BUILD_LOCATION_HELPER

define NBOSP_GEOCLUE_INSTALL_LOCATION_HELPER
	$(INSTALL) -D -m 0755 $(@D)/nbosp-geolocation \
		$(TARGET_DIR)/usr/bin/nbosp-geolocation
	$(INSTALL) -D -m 0755 $(@D)/nbosp-geoclue-agent \
		$(TARGET_DIR)/usr/bin/nbosp-geoclue-agent
	$(INSTALL) -D -m 0755 \
		$(BR2_EXTERNAL_NBOSP_PATH)/package/nbosp-geoclue/S46nbosp-geoclue-agent \
		$(TARGET_DIR)/etc/init.d/S46nbosp-geoclue-agent
	$(INSTALL) -D -m 0644 \
		$(BR2_EXTERNAL_NBOSP_PATH)/package/nbosp-geoclue/novabyte-geoclue.conf \
		$(TARGET_DIR)/etc/geoclue/conf.d/20-novabyte.conf
endef
NBOSP_GEOCLUE_POST_INSTALL_TARGET_HOOKS += NBOSP_GEOCLUE_INSTALL_LOCATION_HELPER

$(eval $(meson-package))
