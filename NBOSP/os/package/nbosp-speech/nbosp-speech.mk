NBOSP_SPEECH_VERSION = 2.0.4
NBOSP_SPEECH_SITE = https://github.com/k2-fsa/sherpa-onnx/releases/download/v$(NBOSP_SPEECH_VERSION)
NBOSP_SPEECH_SOURCE = sherpa-onnx-v$(NBOSP_SPEECH_VERSION)-linux-x64-static.tar.bz2
NBOSP_SPEECH_MODEL = sherpa-onnx-streaming-zipformer-en-20M-2023-02-17
NBOSP_SPEECH_EXTRA_DOWNLOADS = https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$(NBOSP_SPEECH_MODEL).tar.bz2
NBOSP_SPEECH_LICENSE = Apache-2.0
NBOSP_SPEECH_DEPENDENCIES = alsa-lib

# The release archive holds dozens of static tools; only the microphone one is needed.
define NBOSP_SPEECH_EXTRACT_CMDS
	tar -xjf $(NBOSP_SPEECH_DL_DIR)/$(NBOSP_SPEECH_SOURCE) -C $(@D) --strip-components=2 \
		sherpa-onnx-v$(NBOSP_SPEECH_VERSION)-linux-x64-static/bin/sherpa-onnx-alsa
	tar -xjf $(NBOSP_SPEECH_DL_DIR)/$(NBOSP_SPEECH_MODEL).tar.bz2 -C $(@D)
endef

define NBOSP_SPEECH_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/sherpa-onnx-alsa $(TARGET_DIR)/usr/bin/sherpa-onnx-alsa
	$(INSTALL) -D -m 0644 $(@D)/$(NBOSP_SPEECH_MODEL)/encoder-epoch-99-avg-1.int8.onnx \
		$(TARGET_DIR)/usr/share/nbosp-speech/encoder.onnx
	$(INSTALL) -D -m 0644 $(@D)/$(NBOSP_SPEECH_MODEL)/decoder-epoch-99-avg-1.int8.onnx \
		$(TARGET_DIR)/usr/share/nbosp-speech/decoder.onnx
	$(INSTALL) -D -m 0644 $(@D)/$(NBOSP_SPEECH_MODEL)/joiner-epoch-99-avg-1.int8.onnx \
		$(TARGET_DIR)/usr/share/nbosp-speech/joiner.onnx
	$(INSTALL) -D -m 0644 $(@D)/$(NBOSP_SPEECH_MODEL)/tokens.txt \
		$(TARGET_DIR)/usr/share/nbosp-speech/tokens.txt
endef

$(eval $(generic-package))
