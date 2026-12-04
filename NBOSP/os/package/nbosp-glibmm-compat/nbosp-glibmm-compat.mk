# glibmm 2.66 (the glibmm-2.4 API that gtkmm3 needs) forward-declares the
# C class structs of GObject wrappers as "using GFooClass = struct _GFooClass;".
# Since glib 2.86, GDBusActionGroup, GEmblem and GListStore are declared with
# G_DECLARE_FINAL_TYPE, where GFooClass is an anonymous struct typedef, so the
# forward declaration is a conflicting redeclaration and the build dies in
# giomm/wrap_init.cc. 2.66.9 does not fix it and there is no newer 2.66 line.
# Pull in the real glib declarations instead of forward-declaring them.
define NBOSP_GLIBMM2_66_FIX_FINAL_CLASS_DECLS
	find $(@D) -path "*giomm*" \( -name dbusactiongroup.h -o -name emblem.h -o -name liststore.h \) \
		-exec $(SED) 's/^using G\(DBusActionGroup\|Emblem\|ListStore\)Class = struct _G\1Class;$$/#include <gio\/gio.h>/' {} +
endef
GLIBMM2_66_POST_PATCH_HOOKS += NBOSP_GLIBMM2_66_FIX_FINAL_CLASS_DECLS
