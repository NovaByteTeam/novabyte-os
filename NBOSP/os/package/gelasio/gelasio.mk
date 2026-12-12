GELASIO_VERSION = 7ab20e7e5c42791e603b9ee3201a0b49849cfdb2
GELASIO_SITE = https://raw.githubusercontent.com/SorkinType/Gelasio/$(GELASIO_VERSION)/fonts/ttf
GELASIO_SOURCE = Gelasio-Regular.ttf
GELASIO_EXTRA_DOWNLOADS = \
	$(GELASIO_SITE)/Gelasio-Bold.ttf \
	$(GELASIO_SITE)/Gelasio-Italic.ttf \
	$(GELASIO_SITE)/Gelasio-BoldItalic.ttf \
	https://raw.githubusercontent.com/SorkinType/Gelasio/$(GELASIO_VERSION)/OFL.txt
GELASIO_LICENSE = OFL-1.1
GELASIO_LICENSE_FILES = OFL.txt

define GELASIO_EXTRACT_CMDS
	mkdir -p $(@D)
	cp $(GELASIO_DL_DIR)/Gelasio-Regular.ttf $(@D)/Gelasio-Regular.ttf
	cp $(GELASIO_DL_DIR)/Gelasio-Bold.ttf $(@D)/Gelasio-Bold.ttf
	cp $(GELASIO_DL_DIR)/Gelasio-Italic.ttf $(@D)/Gelasio-Italic.ttf
	cp $(GELASIO_DL_DIR)/Gelasio-BoldItalic.ttf $(@D)/Gelasio-BoldItalic.ttf
	cp $(GELASIO_DL_DIR)/OFL.txt $(@D)/OFL.txt
endef

define GELASIO_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0644 $(@D)/Gelasio-Regular.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/gelasio/Gelasio-Regular.ttf
	$(INSTALL) -D -m 0644 $(@D)/Gelasio-Bold.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/gelasio/Gelasio-Bold.ttf
	$(INSTALL) -D -m 0644 $(@D)/Gelasio-Italic.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/gelasio/Gelasio-Italic.ttf
	$(INSTALL) -D -m 0644 $(@D)/Gelasio-BoldItalic.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/gelasio/Gelasio-BoldItalic.ttf
	$(INSTALL) -D -m 0644 $(@D)/OFL.txt \
		$(TARGET_DIR)/usr/share/licenses/gelasio/OFL.txt
endef

$(eval $(generic-package))
