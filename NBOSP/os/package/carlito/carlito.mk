CARLITO_VERSION = 97b86ff6f36da243cc5de16185f9e82eebec2970
CARLITO_SITE = https://raw.githubusercontent.com/google/fonts/$(CARLITO_VERSION)/ofl/carlito
CARLITO_SOURCE = Carlito-Regular.ttf
CARLITO_EXTRA_DOWNLOADS = \
	$(CARLITO_SITE)/Carlito-Bold.ttf \
	$(CARLITO_SITE)/Carlito-Italic.ttf \
	$(CARLITO_SITE)/Carlito-BoldItalic.ttf \
	https://raw.githubusercontent.com/google/fonts/$(CARLITO_VERSION)/ofl/carlito/OFL.txt
CARLITO_LICENSE = OFL-1.1
CARLITO_LICENSE_FILES = OFL.txt

define CARLITO_EXTRACT_CMDS
	mkdir -p $(@D)
	cp $(CARLITO_DL_DIR)/Carlito-Regular.ttf $(@D)/Carlito-Regular.ttf
	cp $(CARLITO_DL_DIR)/Carlito-Bold.ttf $(@D)/Carlito-Bold.ttf
	cp $(CARLITO_DL_DIR)/Carlito-Italic.ttf $(@D)/Carlito-Italic.ttf
	cp $(CARLITO_DL_DIR)/Carlito-BoldItalic.ttf $(@D)/Carlito-BoldItalic.ttf
	cp $(CARLITO_DL_DIR)/OFL.txt $(@D)/OFL.txt
endef

define CARLITO_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0644 $(@D)/Carlito-Regular.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/carlito/Carlito-Regular.ttf
	$(INSTALL) -D -m 0644 $(@D)/Carlito-Bold.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/carlito/Carlito-Bold.ttf
	$(INSTALL) -D -m 0644 $(@D)/Carlito-Italic.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/carlito/Carlito-Italic.ttf
	$(INSTALL) -D -m 0644 $(@D)/Carlito-BoldItalic.ttf \
		$(TARGET_DIR)/usr/share/fonts/truetype/carlito/Carlito-BoldItalic.ttf
	$(INSTALL) -D -m 0644 $(@D)/OFL.txt \
		$(TARGET_DIR)/usr/share/licenses/carlito/OFL.txt
endef

$(eval $(generic-package))
