#include <geoclue.h>

#include <locale.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

static void print_optional(double value, double unknown)
{
	if (!isfinite(value) || value == unknown)
		fputs("null", stdout);
	else
		printf("%.8f", value);
}

int main(int argc, char **argv)
{
	GClueAccuracyLevel accuracy = GCLUE_ACCURACY_LEVEL_STREET;
	GClueSimple *simple;
	GClueLocation *location;
	GError *error = NULL;
	double latitude, longitude, horizontal_accuracy;
	double altitude, heading, speed;
	guint64 timestamp;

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
	timestamp = gclue_location_get_timestamp(location);

	printf("{\"latitude\":%.8f,\"longitude\":%.8f,\"altitude\":",
	       latitude, longitude);
	print_optional(altitude, GCLUE_LOCATION_ALTITUDE_UNKNOWN);
	fputs(",\"accuracy\":", stdout);
	print_optional(horizontal_accuracy, GCLUE_LOCATION_ACCURACY_UNKNOWN);
	fputs(",\"altitudeAccuracy\":null,\"heading\":", stdout);
	print_optional(heading, GCLUE_LOCATION_HEADING_UNKNOWN);
	fputs(",\"speed\":", stdout);
	print_optional(speed, GCLUE_LOCATION_SPEED_UNKNOWN);
	printf(",\"timestamp\":%" G_GUINT64_FORMAT "}\n", timestamp * 1000);

	g_object_unref(simple);
	return 0;

failed:
	g_object_unref(simple);
	return 1;
}
