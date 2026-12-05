#include <geoclue.h>

#include <gio/gio.h>
#include <string.h>
#include <syslog.h>

#define APP_ID "com.novabyte.NovaByte"
#define AGENT_ID "novabyte-geolocation-agent"
#define AGENT_PATH "/org/freedesktop/GeoClue2/Agent"
#define GEOCLUE_NAME "org.freedesktop.GeoClue2"
#define MANAGER_PATH "/org/freedesktop/GeoClue2/Manager"
#define MANAGER_INTERFACE "org.freedesktop.GeoClue2.Manager"
#define AGENT_INTERFACE "org.freedesktop.GeoClue2.Agent"

static const char introspection_xml[] =
	"<node>"
	"<interface name='" AGENT_INTERFACE "'>"
	"<method name='AuthorizeApp'>"
	"<arg type='s' direction='in'/>"
	"<arg type='u' direction='in'/>"
	"<arg type='b' direction='out'/>"
	"<arg type='u' direction='out'/>"
	"</method>"
	"<property name='MaxAccuracyLevel' type='u' access='read'/>"
	"</interface>"
	"</node>";

static void handle_method_call(GDBusConnection *connection,
			       const gchar *sender,
			       const gchar *object_path,
			       const gchar *interface_name,
			       const gchar *method_name,
			       GVariant *parameters,
			       GDBusMethodInvocation *invocation,
			       gpointer user_data)
{
	const gchar *desktop_id;
	guint32 requested_accuracy;
	gboolean authorized;

	(void)connection;
	(void)sender;
	(void)object_path;
	(void)interface_name;
	(void)user_data;

	if (strcmp(method_name, "AuthorizeApp") != 0) {
		g_dbus_method_invocation_return_error(
			invocation, G_DBUS_ERROR, G_DBUS_ERROR_UNKNOWN_METHOD,
			"Unsupported GeoClue agent method");
		return;
	}

	g_variant_get(parameters, "(&su)", &desktop_id, &requested_accuracy);
	authorized = strcmp(desktop_id, APP_ID) == 0;
	g_dbus_method_invocation_return_value(
		invocation,
		g_variant_new("(bu)", authorized, requested_accuracy));
}

static GVariant *get_property(GDBusConnection *connection,
			      const gchar *sender,
			      const gchar *object_path,
			      const gchar *interface_name,
			      const gchar *property_name,
			      GError **error,
			      gpointer user_data)
{
	(void)connection;
	(void)sender;
	(void)object_path;
	(void)interface_name;
	(void)user_data;

	if (strcmp(property_name, "MaxAccuracyLevel") == 0)
		return g_variant_new_uint32(GCLUE_ACCURACY_LEVEL_EXACT);

	g_set_error(error, G_DBUS_ERROR, G_DBUS_ERROR_UNKNOWN_PROPERTY,
		    "Unsupported GeoClue agent property: %s", property_name);
	return NULL;
}

static const GDBusInterfaceVTable agent_vtable = {
	.method_call = handle_method_call,
	.get_property = get_property,
};

static void on_agent_registered(GObject *source_object,
				GAsyncResult *result,
				gpointer user_data)
{
	GError *error = NULL;
	GVariant *reply = g_dbus_connection_call_finish(
		G_DBUS_CONNECTION(source_object), result, &error);

	(void)user_data;
	if (!reply) {
		syslog(LOG_ERR, "Cannot register GeoClue authorization agent: %s",
		       error->message);
		g_clear_error(&error);
		return;
	}

	g_variant_unref(reply);
	syslog(LOG_INFO, "Registered GeoClue authorization agent");
}

static void on_geoclue_appeared(GDBusConnection *connection,
				const gchar *name,
				const gchar *name_owner,
				gpointer user_data)
{
	(void)name;
	(void)name_owner;
	(void)user_data;

	g_dbus_connection_call(
		connection, GEOCLUE_NAME, MANAGER_PATH, MANAGER_INTERFACE,
		"AddAgent", g_variant_new("(s)", AGENT_ID),
		G_VARIANT_TYPE("()"), G_DBUS_CALL_FLAGS_NONE, 5000, NULL,
		on_agent_registered, NULL);
}

int main(void)
{
	GDBusConnection *connection;
	GDBusNodeInfo *node_info;
	GMainLoop *main_loop;
	GError *error = NULL;
	guint registration_id;

	openlog("nbosp-geoclue-agent", LOG_PID, LOG_DAEMON);
	connection = g_bus_get_sync(G_BUS_TYPE_SYSTEM, NULL, &error);
	if (!connection) {
		syslog(LOG_ERR, "Cannot connect to the system bus: %s",
		       error->message);
		g_clear_error(&error);
		return 1;
	}

	node_info = g_dbus_node_info_new_for_xml(introspection_xml, &error);
	if (!node_info) {
		syslog(LOG_ERR, "Cannot define GeoClue agent: %s", error->message);
		g_clear_error(&error);
		g_object_unref(connection);
		return 1;
	}

	registration_id = g_dbus_connection_register_object(
		connection, AGENT_PATH, node_info->interfaces[0], &agent_vtable,
		NULL, NULL, &error);
	g_dbus_node_info_unref(node_info);
	if (registration_id == 0) {
		syslog(LOG_ERR, "Cannot export GeoClue agent: %s", error->message);
		g_clear_error(&error);
		g_object_unref(connection);
		return 1;
	}

	g_bus_watch_name_on_connection(
		connection, GEOCLUE_NAME, G_BUS_NAME_WATCHER_FLAGS_NONE,
		on_geoclue_appeared, NULL, NULL, NULL);
	main_loop = g_main_loop_new(NULL, FALSE);
	g_main_loop_run(main_loop);

	g_main_loop_unref(main_loop);
	g_dbus_connection_unregister_object(connection, registration_id);
	g_object_unref(connection);
	closelog();
	return 0;
}
