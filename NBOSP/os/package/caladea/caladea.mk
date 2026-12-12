CALADEA_VERSION = 336a529cfad3d103d6527752686f8331d13e820a
CALADEA_SITE = https://raw.githubusercontent.com/googlefonts/caladea/$(CALADEA_VERSION)/fonts/ttf
CALADEA_SOURCE = Caladea-Regular.ttf
CALADEA_EXTRA_DOWNLOADS = \
	$(CALADEA_SITE)/Caladea-Bold.ttf \
	$(CALADEA_SITE)/Caladea-Italic.ttf \
	$(CALADEA_SITE)/Caladea-BoldItalic.ttf \
	https://raw.githubusercontent.com/googlefonts/caladea/$(CALADEA_VERSION)/OFL.txt
CALADEA_LICENSE = OFL-1.1
CALADEA_LICENSE_FILES = OFL.txt

define CALADEA_EXTRACT_CMDS
	mkdir -p $(@D)
	cp $(CALADEA_DL_DIR)/Caladea-Regular.ttf $(@D)/Caladea-Regular.ttf
	cp $(CALADEA_DL_DIR)/Caladea-Bold.ttf $(@D)/Caladea-Bold.ttf
	cp $(CALADEA_DL_DIR)/Caladea-Italic.ttf $(@D)/Caladea-Italic.ttf
	cp $(CALADEA_DL_DIR)/Caladea-BoldItalic.ttf $(@D)/Caladea-BoldItalic.ttf
	cp $(CALADEA_DL_DIR)/OFL.txt $(@D)/OFL.txt
endef

define CALADEA_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0644 $(@D)/Caladea-Regular.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/caladea/Caladea-Regular.ttf
	$(INSTALL) -D -m 0644 $(@D)/Caladea-Bold.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/caladea/Caladea-Bold.ttf
	$(INSTALL) -D -m 0644 $(@D)/Caladea-Italic.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/caladea/Caladea-Italic.ttf
	$(INSTALL) -D -m 0644 $(@D)/Caladea-BoldItalic.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/caladea/Caladea-BoldItalic.ttf
	$(INSTALL) -D -m 0644 $(@D)/OFL.txt \
		$(TARGET_DIR)/usr/share/licenses/caladea/OFL.txt
endef

$(eval $(generic-package))
