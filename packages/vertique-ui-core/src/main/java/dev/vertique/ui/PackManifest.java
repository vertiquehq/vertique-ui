package dev.vertique.ui;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;

/** The strictly parsed {@code manifest.properties} of one asset pack. */
record PackManifest(String name, String version, int coreMajor, List<String> requires, Map<String, String> checksums) {

    static final String FILE_NAME = "manifest.properties";

    private static final int MAX_BYTES = 64 * 1024;
    private static final String SHA_PREFIX = "sha256.";
    private static final Set<String> KEYS = Set.of("format", "name", "version", "coreMajor", "requires");
    private static final Pattern VERSION =
            Pattern.compile("(\\d{1,4})\\.\\d{1,4}\\.\\d{1,4}(?:[-+][0-9A-Za-z.+-]{1,32})?");
    private static final Pattern DIGITS = Pattern.compile("\\d{1,4}");
    private static final Pattern SLUG = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private static final int MAX_REQUIRES = 16;
    private static final Pattern SHA = Pattern.compile("[0-9a-f]{64}");

    /** The major component of {@link #version()}. */
    int major() {
        return Integer.parseInt(version.substring(0, version.indexOf('.')));
    }

    static PackManifest parse(String slug, byte[] raw) {
        if (raw.length > MAX_BYTES) {
            throw fail(slug, "the manifest is larger than " + MAX_BYTES + " bytes");
        }
        String text = new String(raw, StandardCharsets.ISO_8859_1);
        String[] lines = text.split("\n", -1);
        int count = lines.length;
        if (lines[count - 1].isEmpty()) {
            count--;
        }
        Map<String, String> values = new TreeMap<>();
        for (int i = 0; i < count; i++) {
            String line = lines[i].endsWith("\r") ? lines[i].substring(0, lines[i].length() - 1) : lines[i];
            int eq = line.indexOf('=');
            if (eq <= 0 || eq == line.length() - 1) {
                throw fail(slug, "line " + (i + 1) + " is not a key=value pair");
            }
            String key = line.substring(0, eq);
            String value = line.substring(eq + 1);
            if (!printable(key) || !printable(value)) {
                throw fail(slug, "line " + (i + 1) + " has a character that is not visible ASCII");
            }
            if (!KEYS.contains(key) && !key.startsWith(SHA_PREFIX)) {
                throw fail(slug, "line " + (i + 1) + " has the unknown key '" + key + "'");
            }
            if (values.put(key, value) != null) {
                throw fail(slug, "the key '" + key + "' appears more than once");
            }
        }
        if (!"1".equals(values.get("format"))) {
            throw fail(slug, "format must be 1");
        }
        if (!slug.equals(values.get("name"))) {
            throw fail(slug, "name must be '" + slug + "' but is '" + values.get("name") + "'");
        }
        String version = values.get("version");
        if (version == null || !VERSION.matcher(version).matches()) {
            throw fail(slug, "version is missing or is not d.d.d[-qualifier]");
        }
        String coreMajor = values.get("coreMajor");
        if (coreMajor == null || !DIGITS.matcher(coreMajor).matches()) {
            throw fail(slug, "coreMajor is missing or is not a number");
        }
        List<String> requires = requires(slug, values.get("requires"));
        Map<String, String> checksums = new TreeMap<>();
        for (Map.Entry<String, String> entry : values.entrySet()) {
            if (!entry.getKey().startsWith(SHA_PREFIX)) {
                continue;
            }
            String file = entry.getKey().substring(SHA_PREFIX.length());
            if (!SHA.matcher(entry.getValue()).matches()) {
                throw fail(slug, "the checksum of '" + file + "' is not 64 lowercase hex characters");
            }
            checksums.put(file, entry.getValue());
        }
        return new PackManifest(
                slug, version, Integer.parseInt(coreMajor), requires, Collections.unmodifiableMap(checksums));
    }

    /**
     * The direct pack dependencies: comma-separated slugs without spaces, never the pack itself, none repeated. An
     * absent key means none.
     */
    private static List<String> requires(String slug, String value) {
        if (value == null) {
            return List.of();
        }
        List<String> requires = new ArrayList<>();
        for (String required : value.split(",", -1)) {
            if (!SLUG.matcher(required).matches() || required.length() > 64) {
                throw fail(slug, "requires lists '" + required + "', which is not a pack slug");
            }
            if (required.equals(slug)) {
                throw fail(slug, "requires lists the pack itself");
            }
            if (requires.contains(required)) {
                throw fail(slug, "requires lists '" + required + "' more than once");
            }
            requires.add(required);
        }
        if (requires.size() > MAX_REQUIRES) {
            throw fail(slug, "requires lists more than " + MAX_REQUIRES + " packs");
        }
        return List.copyOf(requires);
    }

    private static boolean printable(String s) {
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c < 0x21 || c > 0x7e) {
                return false;
            }
        }
        return true;
    }

    private static UiAssetsException fail(String slug, String message) {
        return new UiAssetsException("UI pack '" + slug + "': invalid " + FILE_NAME + ": " + message);
    }
}
