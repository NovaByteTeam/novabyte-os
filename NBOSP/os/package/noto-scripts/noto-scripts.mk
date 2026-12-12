NOTO_SCRIPTS_VERSION = ffebf8c1ee449e544955a7e813c54f9b73848eac
NOTO_SCRIPTS_SITE = https://raw.githubusercontent.com/googlefonts/noto-fonts/$(NOTO_SCRIPTS_VERSION)/hinted/ttf/NotoSansHebrew
NOTO_SCRIPTS_SOURCE = NotoSansHebrew-Regular.ttf
NOTO_SCRIPTS_FONTS = \
	NotoSansHebrew \
	NotoSansThai \
	NotoSansTamil \
	NotoSansTelugu \
	NotoSansGujarati \
	NotoSansGurmukhi \
	NotoSansKannada \
	NotoSansMalayalam \
	NotoSansSinhala \
	NotoSansKhmer \
	NotoSansLao \
	NotoSansMyanmar \
	NotoSansEthiopic \
	NotoSansGeorgian \
	NotoSansArmenian \
	NotoSansSymbols \
	NotoSansSymbols2 \
	NotoSansMath
NOTO_SCRIPTS_EXTRA_DOWNLOADS = \
	$(foreach font,$(filter-out NotoSansHebrew,$(NOTO_SCRIPTS_FONTS)),https://raw.githubusercontent.com/googlefonts/noto-fonts/$(NOTO_SCRIPTS_VERSION)/hinted/ttf/$(font)/$(font)-Regular.ttf) \
	https://raw.githubusercontent.com/googlefonts/noto-fonts/$(NOTO_SCRIPTS_VERSION)/LICENSE
NOTO_SCRIPTS_LICENSE = OFL-1.1
NOTO_SCRIPTS_LICENSE_FILES = LICENSE

define NOTO_SCRIPTS_EXTRACT_CMDS
	mkdir -p $(@D)
	for font in $(NOTO_SCRIPTS_FONTS); do \
		cp $(NOTO_SCRIPTS_DL_DIR)/$$font-Regular.ttf $(@D)/$$font-Regular.ttf || exit 1; \
	done
	cp $(NOTO_SCRIPTS_DL_DIR)/LICENSE $(@D)/LICENSE
endef

define NOTO_SCRIPTS_INSTALL_TARGET_CMDS
	for font in $(NOTO_SCRIPTS_FONTS); do \
		$(INSTALL) -D -m 0644 $(@D)/$$font-Regular.ttf \
			$(TARGET_DIR)/usr/share/fonts/truetype/noto/$$font-Regular.ttf || exit 1; \
	done
	$(INSTALL) -D -m 0644 $(@D)/LICENSE \
		$(TARGET_DIR)/usr/share/licenses/noto-scripts/OFL.txt
endef

$(eval $(generic-package))
