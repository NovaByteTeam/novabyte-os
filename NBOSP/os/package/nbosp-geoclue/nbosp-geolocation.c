#include <geoclue.h>

#include <locale.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

/*
 * GeoClue's public libgeoclue-2.0 headers only expose plain gdouble
 * properties for altitude/accuracy/heading/speed; there is no stable,
 * publicly-exported "unknown" sentinel macro to compare against (the
 * internal daemon code uses its own private sentinel, not part of the
 * installed API). Treating any non-finite value as unknown is the
 * correct, header-independent check here.
 */
static void print_optional(double value)
{
	if (!isfinite(value))
		fputs("null", stdout);
	else
		printf("%.8f", value);
}

int main(int argc, char **argv)
{
	/*
	 * Non-high-accuracy requests should work with IP-only providers too.
	 * A virtual machine may have no Wi-Fi scan for BeaconDB to locate.
	 */
	GClueAccuracyLevel accuracy = GCLUE_ACCURACY_LEVEL_CITY;
	GClueSimple *simple;
	GClueLocation *location;
	GError *error = NULL;
	double latitude, longitude, horizontal_accuracy;
	double altitude, heading, speed;
	GVariant *timestamp_variant;
	guint64 timestamp_sec = 0, timestamp_usec = 0;

	if (argc == 2 && strcmp(argv[1], "--high-accuracy") == 0)
		accuracy = GCLUE_ACCURACY_LEVEL_EXACT;
	else if (argc != 1) {
		fputs("Invalid geolocation helper arguments\n", stderr);
		return 2;
	}

	setlocale(LC_NUMERIC, "C");
	simple = gclue_simple_new_sync(
		"com.novabyte.NovaByte", accuracy, NULL, &error);
	if (simple == NULL) {
		fprintf(stderr, "%s\n", error ? error->message : "GeoClue returned no client");
		g_clear_error(&error);
		return 1;
	}

	location = gclue_simple_get_location(simple);
	if (location == NULL) {
		fputs("GeoClue returned no location fix\n", stderr);
		goto failed;
	}

	latitude = gclue_location_get_latitude(location);
	longitude = gclue_location_get_longitude(location);
	horizontal_accuracy = gclue_location_get_accuracy(location);
	if (!isfinite(latitude) || latitude < -90.0 || latitude > 90.0 ||
	    !isfinite(longitude) || longitude < -180.0 || longitude > 180.0) {
		fputs("GeoClue returned invalid coordinates\n", stderr);
		goto failed;
	}

	altitude = gclue_location_get_altitude(location);
	heading = gclue_location_get_heading(location);
	speed = gclue_location_get_speed(location);

	/*
	 * "Timestamp" is a GVariant of type (tt): seconds and microseconds
	 * since the Epoch (see org.freedesktop.GeoClue2.Location and
	 * gclue_location_get_timestamp()). The returned GVariant is owned
	 * by location (transfer none) -- do not unref it.
	 */
	timestamp_variant = gclue_location_get_timestamp(location);
	if (timestamp_variant != NULL)
		g_variant_get(timestamp_variant, "(tt)",
		              &timestamp_sec, &timestamp_usec);

	printf("{\"latitude\":%.8f,\"longitude\":%.8f,\"altitude\":",
	       latitude, longitude);
	print_optional(altitude);
	fputs(",\"accuracy\":", stdout);
	print_optional(horizontal_accuracy);
	fputs(",\"altitudeAccuracy\":null,\"heading\":", stdout);
	print_optional(heading);
	fputs(",\"speed\":", stdout);
	print_optional(speed);
	printf(",\"timestamp\":%" G_GUINT64_FORMAT "}\n",
	       timestamp_sec * 1000 + timestamp_usec / 1000);

	g_object_unref(simple);
	return 0;

failed:
	g_object_unref(simple);
	return 1;
}
